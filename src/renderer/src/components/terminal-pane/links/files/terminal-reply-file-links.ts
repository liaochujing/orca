import type { IBuffer, ILink } from '@xterm/xterm'
import type { Nodes } from 'mdast'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { parseTerminalMarkdownFileHref } from '../../../../../../shared/terminal/links/terminal-markdown-file-links'
import { terminalRangeHasOscLink } from '../../../../../../shared/terminal/links/terminal-osc-link-cells'
import type { ParsedTerminalFileLink } from '../../../../../../shared/terminal/links/terminal-links'

type ReplyFileLink = {
  parsed: ParsedTerminalFileLink
  range: ILink['range']
  cwd?: string
  isBufferValid: () => boolean
}

const parser = unified().use(remarkParse)
const MAX_LABEL_ROWS = 12
const MAX_REMEMBERED_LABELS = 128
const MAX_LABEL_LENGTH = 512
const MAX_HREF_LENGTH = 2048

function labelText(node: Nodes): string {
  if (node.type === 'text' || node.type === 'inlineCode') {
    return node.value
  }
  return 'children' in node ? node.children.map(labelText).join('') : ''
}

type ReplyTargets = Map<string, string | null>

function mergeTarget(targets: ReplyTargets, label: string, href: string | null): void {
  const previous = targets.get(label)
  targets.set(label, previous === undefined || previous === href ? href : null)
}

function replyFileTargets(message: string, previousReply?: string): ReplyTargets {
  const targets = new Map<string, string | null>()
  function visit(node: Nodes): void {
    if (node.type === 'link') {
      mergeTarget(targets, labelText(node), node.url)
    } else if ('children' in node) {
      node.children.forEach(visit)
    }
  }
  visit(parser.parse(message))
  // The previous turn can still be on screen with the same label pointing somewhere else.
  if (previousReply?.includes('](') && previousReply !== message) {
    for (const [label, href] of replyFileTargets(previousReply)) {
      if (targets.has(label) && targets.get(label) !== href) {
        targets.set(label, null)
      }
    }
  }
  return targets
}

type LabelFragment = {
  text: string
  range: ILink['range']
  startsLine: boolean
  endsLine: boolean
}

function labelFragments(buffer: IBuffer, row: number): LabelFragment[] {
  const line = buffer.getLine(row - 1)
  if (!line) {
    return []
  }
  const fragments: LabelFragment[] = []
  const cell = buffer.getNullCell()
  for (let x = 0; x < line.length; x++) {
    if (!line.getCell(x, cell)?.isUnderline()) {
      continue
    }
    const start = x
    while (x < line.length && line.getCell(x, cell)?.isUnderline()) {
      x++
    }
    const range = { start: { x: start + 1, y: row }, end: { x, y: row } }
    if (!terminalRangeHasOscLink(buffer, range)) {
      fragments.push({
        text: line.translateToString(false, start, x),
        range,
        startsLine: !line.translateToString(false, 0, start).trim(),
        endsLine: !line.translateToString(true, x).trim()
      })
    }
  }
  return fragments
}

function matchesWrappedLabel(label: string, parts: string[], hovered: number): boolean {
  // Adjacent rows can be separate links. Only consider spans containing the hovered row.
  for (let start = hovered; start >= 0; start--) {
    let remaining = label
    for (let i = start; i < parts.length && remaining.startsWith(parts[i]); i++) {
      remaining = remaining.slice(parts[i].length).trimStart()
      if (!remaining && i >= hovered) {
        return true
      }
    }
  }
  return false
}

// The transcript wraps at spaces and splits long words. Keep only the hovered row clickable.
function labelDestination(
  buffer: IBuffer,
  fragment: LabelFragment,
  targets: Map<string, string | null>
): string | null {
  const direct = targets.get(fragment.text)
  if (direct === null) {
    return null
  }
  const parts = [fragment.text]
  let first = fragment
  let last = fragment
  while (first.startsLine && parts.length < MAX_LABEL_ROWS) {
    const previous = labelFragments(buffer, first.range.start.y - 1).at(-1)
    if (!previous?.endsLine) {
      break
    }
    parts.unshift(previous.text)
    first = previous
  }
  const hovered = parts.length - 1
  while (last.endsLine && parts.length < MAX_LABEL_ROWS) {
    const next = labelFragments(buffer, last.range.start.y + 1)[0]
    if (!next?.startsLine) {
      break
    }
    parts.push(next.text)
    last = next
  }
  if (parts.length === 1) {
    return direct ?? null
  }
  let match = direct
  for (const [label, href] of targets) {
    if (!matchesWrappedLabel(label, parts, hovered)) {
      continue
    }
    if (!href || (match && match !== href)) {
      return null
    }
    match = href
  }
  return match ?? null
}

function fileDestination(href: string | null) {
  if (!href || href.startsWith('#') || href.includes('?')) {
    return null
  }
  const target = parseTerminalMarkdownFileHref(href)
  return target && !/^[\\/]{2}/.test(target.pathText) && !/\p{Cc}/u.test(target.pathText)
    ? target
    : null
}

// The status' previous message lacks source/session metadata. Only retain completions we observed.
function rememberTarget(
  history: ReplyTargets,
  label: string,
  href: string | null,
  cwd?: string
): void {
  if (label.length > MAX_LABEL_LENGTH) {
    return
  }
  const target = href && href.length <= MAX_HREF_LENGTH ? fileDestination(href) : null
  // A relative path without the original cwd could open a different file after a cd.
  const reusable = target && (cwd || /^(?:\/|[A-Za-z]:[\\/])/.test(target.pathText))
  history.delete(label)
  history.set(label, reusable ? href : null)
  if (history.size > MAX_REMEMBERED_LABELS) {
    const oldest = history.keys().next().value
    if (oldest !== undefined) {
      history.delete(oldest)
    }
  }
}

// A Codex transcript keeps the underlined label after the live status moves to the next turn.
export function createReplyFileLinkReader(
  readStatus: () => AgentStatusEntry | undefined,
  readBuffer: () => IBuffer,
  readHost?: () => string | null
) {
  const remembered: ReplyTargets = new Map()
  let scope: string | undefined
  let cached:
    | { message: string; previous?: string; completed: boolean; targets: ReplyTargets }
    | undefined

  function refresh(status: AgentStatusEntry | undefined, completedOnly = false): ReplyTargets {
    const session = status?.providerSession
    const id = session?.id ?? status?.orcaSessionId ?? status?.firstStateStartedAt
    const owner =
      readHost && id != null && status?.agentType === 'codex' && !status.sessionBoundary
        ? JSON.stringify([
            readHost(),
            status.worktreeId,
            status.connectionId,
            session?.key,
            id,
            session?.cwd
          ])
        : undefined
    if (owner !== scope) {
      scope = owner
      remembered.clear()
      cached = undefined
    }
    const completed = owner !== undefined && status?.state === 'done'
    const message = status?.lastAssistantMessage
    if (
      status?.agentType !== 'codex' ||
      status.sessionBoundary ||
      status.lastAssistantMessageIsToolOutput ||
      (completedOnly && !completed) ||
      !message?.includes('](')
    ) {
      return remembered
    }
    const previous = status.lastCompletedAssistantMessage
    if (
      cached?.message === message &&
      cached.previous === previous &&
      cached.completed === completed
    ) {
      return cached.targets
    }
    const targets = new Map(remembered)
    for (const [label, href] of replyFileTargets(message, previous)) {
      mergeTarget(targets, label, href)
      if (completed) {
        rememberTarget(remembered, label, targets.get(label) ?? null, session?.cwd)
      }
    }
    cached = { message, previous, completed, targets }
    return targets
  }

  function rememberCompletedReply(): void {
    refresh(readStatus(), true)
  }

  function readReplyLinks(row: number): ReplyFileLink[] {
    const buffer = readBuffer()
    if (buffer.type !== 'alternate') {
      return []
    }
    const status = readStatus()
    if (
      status?.agentType !== 'codex' ||
      status.sessionBoundary ||
      status.lastAssistantMessageIsToolOutput
    ) {
      return []
    }
    const fragments = labelFragments(buffer, row)
    if (!fragments.length) {
      return []
    }
    const targets = refresh(status)
    const owner = scope
    const links: ReplyFileLink[] = []
    for (const fragment of fragments) {
      const href = labelDestination(buffer, fragment, targets)
      const target = fileDestination(href)
      if (!target) {
        continue
      }
      const { text: displayText, range } = fragment
      links.push({
        parsed: { ...target, displayText, startIndex: 0, endIndex: displayText.length },
        range,
        cwd: status.providerSession?.cwd,
        isBufferValid: () => {
          const current = readStatus()
          const latest = refresh(current)
          return (
            current?.agentType === 'codex' &&
            !current.sessionBoundary &&
            !current.lastAssistantMessageIsToolOutput &&
            scope === owner &&
            (owner !== undefined ||
              (current.lastAssistantMessage === status.lastAssistantMessage &&
                current.lastCompletedAssistantMessage === status.lastCompletedAssistantMessage)) &&
            current.providerSession?.id === status.providerSession?.id &&
            current.providerSession?.cwd === status.providerSession?.cwd &&
            readBuffer() === buffer &&
            labelFragments(buffer, row).some(
              (part) =>
                part.range.start.x === range.start.x &&
                part.text === displayText &&
                labelDestination(buffer, part, latest) === href
            )
          )
        }
      })
    }
    return links
  }

  return { readReplyLinks, rememberCompletedReply }
}

export type ReplyFileLinkReader = ReturnType<typeof createReplyFileLinkReader>['readReplyLinks']
