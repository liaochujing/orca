// Layout-owner builds: an empty split group the window drew is main's too, so main's frames keep it.

import type { AppState } from '@/store/types'
import { newGroupSplitOf } from './layout-owner-new-group-split'
import { sendLayoutApply, type WindowLayoutCommand } from './layout-apply-send'

const DRAWN = { apply: () => {}, asToday: () => {}, drawn: true } as const
const EMPTY_GROUP_CREATE_TIMEOUT_MS = 5_000
const pendingEmptyGroupCreates = new Map<string, Promise<boolean>>()

function send(state: AppState, worktreeId: string, command: WindowLayoutCommand): void {
  sendLayoutApply(state, worktreeId, command, DRAWN)
}

/** Resolves once `createEmptyGroup` is accepted by main/host (or immediately when no create is in flight). */
export function waitForEmptyGroupCreated(groupId: string): Promise<boolean> {
  return pendingEmptyGroupCreates.get(groupId) ?? Promise.resolve(true)
}

/** After the window drew `groupId` empty; the workspace's only group needs no main copy. */
export function sendEmptyGroupCreated(state: AppState, worktreeId: string, groupId: string): void {
  const placed = newGroupSplitOf(state, worktreeId, groupId, '')
  if (!placed) {
    return
  }
  let resolvePending!: (ok: boolean) => void
  let timer: ReturnType<typeof setTimeout> | undefined
  const pending = new Promise<boolean>((resolve) => {
    resolvePending = resolve
  })
  const settle = (ok: boolean): void => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    if (pendingEmptyGroupCreates.get(groupId) === pending) {
      pendingEmptyGroupCreates.delete(groupId)
    }
    resolvePending(ok)
  }
  timer = setTimeout(() => settle(false), EMPTY_GROUP_CREATE_TIMEOUT_MS)
  pendingEmptyGroupCreates.set(groupId, pending)
  const sent = sendLayoutApply(
    state,
    worktreeId,
    { type: 'createEmptyGroup', groupId, split: placed.split },
    {
      apply: () => settle(true),
      asToday: () => settle(true),
      refused: () => settle(false),
      drawn: true
    }
  )
  if (!sent) {
    settle(true)
  }
}

export function sendEmptyGroupClosed(state: AppState, worktreeId: string, groupId: string): void {
  send(state, worktreeId, { type: 'closeEmptyGroup', groupId })
}
