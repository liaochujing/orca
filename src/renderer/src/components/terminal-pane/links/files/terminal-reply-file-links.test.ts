import { Terminal } from '@xterm/headless'
import { expect, it } from 'vitest'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { createReplyFileLinkReader } from './terminal-reply-file-links'

it('keeps a Codex label across turns but never retargets the old text to a different file', async () => {
  const terminal = new Terminal({ allowProposedApi: true })
  try {
    await new Promise<void>((resolve) => terminal.write('\x1b[?1049h\x1b[4m演示\x1b[0m', resolve))
    const message = '[演示](/project/v1/terminal.mp4)'
    let status: AgentStatusEntry = {
      paneKey: 'tab:1',
      agentType: 'codex',
      state: 'done',
      prompt: '',
      stateStartedAt: 1,
      updatedAt: 1,
      stateHistory: [],
      providerSession: { key: 'session_id', id: 'one' },
      lastAssistantMessage: message
    }
    const { readReplyLinks, rememberCompletedReply } = createReplyFileLinkReader(
      () => status,
      () => terminal.buffer.active,
      () => 'office'
    )
    rememberCompletedReply()
    status = {
      ...status,
      state: 'working',
      lastAssistantMessage: undefined,
      lastCompletedAssistantMessage: message
    }
    const [original] = readReplyLinks(1)
    expect(original.parsed.pathText).toBe('/project/v1/terminal.mp4')
    status = {
      ...status,
      state: 'done',
      lastAssistantMessage: 'Done',
      lastCompletedAssistantMessage: undefined
    }
    expect(original.isBufferValid()).toBe(true)
    status = { ...status, lastAssistantMessage: '[演示](/project/v2/terminal.mp4)' }
    expect(original.isBufferValid()).toBe(false)
    expect(readReplyLinks(1)).toEqual([])
  } finally {
    terminal.dispose()
  }
})
