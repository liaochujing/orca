import { useSyncExternalStore } from 'react'
import type { TabGroupLayoutNode } from '../../../../../shared/workspace-layout/tab-groups/tab-types'

export type SplitPaneAccentColor = {
  readonly id: string
  readonly label: string
  readonly light: string
  readonly dark: string
}

/** Curated 8-hue palette tuned for legibility on both light and dark surfaces. */
export const SPLIT_PANE_ACCENT_PALETTE: readonly SplitPaneAccentColor[] = [
  { id: 'blue', label: '靛蓝', light: '#2563eb', dark: '#60a5fa' },
  { id: 'emerald', label: '翡翠', light: '#059669', dark: '#34d399' },
  { id: 'violet', label: '紫罗兰', light: '#7c3aed', dark: '#a78bfa' },
  { id: 'amber', label: '琥珀', light: '#d97706', dark: '#fbbf24' },
  { id: 'rose', label: '玫瑰', light: '#e11d48', dark: '#fb7185' },
  { id: 'cyan', label: '青碧', light: '#0891b2', dark: '#22d3ee' },
  { id: 'orange', label: '赤橙', light: '#ea580c', dark: '#fb923c' },
  { id: 'fuchsia', label: '品红', light: '#c026d3', dark: '#e879f9' }
] as const

const PALETTE_BY_ID = new Map<string, SplitPaneAccentColor>(
  SPLIT_PANE_ACCENT_PALETTE.map((entry) => [entry.id, entry])
)

const STORAGE_KEY = 'orca.custom.splitPaneAccentOverrides.v1'
const MAX_STORED_OVERRIDES = 256

type Listeners = Set<() => void>
const listeners: Listeners = new Set()

let overridesCache: Readonly<Record<string, string>> | null = null
let versionCounter = 0

/** Stable in-memory auto assignments so closing one split never recolors surviving siblings. */
const autoAssignedByGroupId = new Map<string, string>()

function notifyListeners(): void {
  versionCounter += 1
  for (const listener of listeners) {
    listener()
  }
}

function readStoredOverrides(): Readonly<Record<string, string>> {
  if (overridesCache !== null) {
    return overridesCache
  }
  if (typeof window === 'undefined' || !window.localStorage) {
    overridesCache = {}
    return overridesCache
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      overridesCache = {}
      return overridesCache
    }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      overridesCache = {}
      return overridesCache
    }
    const clean: Record<string, string> = {}
    for (const [groupId, colorId] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof colorId === 'string' && PALETTE_BY_ID.has(colorId)) {
        clean[groupId] = colorId
      }
    }
    overridesCache = clean
    return overridesCache
  } catch {
    overridesCache = {}
    return overridesCache
  }
}

function writeStoredOverrides(next: Record<string, string>): void {
  const entries = Object.entries(next)
  const bounded =
    entries.length > MAX_STORED_OVERRIDES
      ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_OVERRIDES))
      : next
  overridesCache = bounded
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded))
    } catch {
      // Ignore quota errors in restricted environments.
    }
  }
  notifyListeners()
}

let storageListenerAttached = false

function ensureStorageListener(): void {
  if (storageListenerAttached || typeof window === 'undefined') {
    return
  }
  storageListenerAttached = true
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) {
      return
    }
    overridesCache = null
    notifyListeners()
  })
}

function subscribe(listener: () => void): () => void {
  ensureStorageListener()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getVersionSnapshot(): number {
  return versionCounter
}

/** Subscribe to manual split-pane color changes (including cross-window localStorage updates). */
export function useSplitPaneColorVersion(): number {
  return useSyncExternalStore(subscribe, getVersionSnapshot, getVersionSnapshot)
}

export function getManualSplitPaneColorId(groupId: string): string | null {
  return readStoredOverrides()[groupId] ?? null
}

/** Manually assign a border color to a split group, or pass null to revert to auto assignment. */
export function setManualSplitPaneColorId(groupId: string, colorId: string | null): void {
  const current = readStoredOverrides()
  if (colorId === null) {
    if (!(groupId in current)) {
      return
    }
    const next = { ...current }
    delete next[groupId]
    writeStoredOverrides(next)
    return
  }
  if (!PALETTE_BY_ID.has(colorId) || current[groupId] === colorId) {
    return
  }
  writeStoredOverrides({ ...current, [groupId]: colorId })
}

export function collectLayoutGroupIds(node: TabGroupLayoutNode | undefined): string[] {
  if (!node) {
    return []
  }
  const ids: string[] = []
  const visit = (cur: TabGroupLayoutNode): void => {
    if (cur.type === 'leaf') {
      ids.push(cur.groupId)
      return
    }
    visit(cur.first)
    visit(cur.second)
  }
  visit(node)
  return ids
}

/**
 * Resolve one distinct accent color per split group in the layout tree:
 * - Manual overrides always win.
 * - Existing groups keep their previous auto-assigned color unless it collides with a manual override.
 * - Newly added split groups automatically pick the first unused palette color in the current window.
 */
export function resolveSplitPaneAccentsByGroupId(
  layout: TabGroupLayoutNode | undefined
): ReadonlyMap<string, SplitPaneAccentColor> {
  const result = new Map<string, SplitPaneAccentColor>()
  if (!layout || layout.type !== 'split') {
    return result
  }
  const groupIds = collectLayoutGroupIds(layout)
  const overrides = readStoredOverrides()
  const usageCounts = new Map<string, number>(
    SPLIT_PANE_ACCENT_PALETTE.map((entry) => [entry.id, 0])
  )

  // Pass 1: honor manual overrides first so auto assignments avoid colliding with explicit picks.
  const unresolved: string[] = []
  for (const groupId of groupIds) {
    const manualId = overrides[groupId]
    const manual = manualId ? PALETTE_BY_ID.get(manualId) : undefined
    if (manual) {
      result.set(groupId, manual)
      usageCounts.set(manual.id, (usageCounts.get(manual.id) ?? 0) + 1)
    } else {
      unresolved.push(groupId)
    }
  }

  // Pass 2: retain existing auto assignments when still unused in this window.
  const needsFreshColor: string[] = []
  for (const groupId of unresolved) {
    const prevId = autoAssignedByGroupId.get(groupId)
    const prev = prevId ? PALETTE_BY_ID.get(prevId) : undefined
    if (prev && (usageCounts.get(prev.id) ?? 0) === 0) {
      result.set(groupId, prev)
      usageCounts.set(prev.id, 1)
    } else {
      needsFreshColor.push(groupId)
    }
  }

  // Pass 3: assign the least-used (preferring unused) palette color to new splits.
  for (const groupId of needsFreshColor) {
    let best = SPLIT_PANE_ACCENT_PALETTE[0]!
    let bestCount = Number.POSITIVE_INFINITY
    for (const candidate of SPLIT_PANE_ACCENT_PALETTE) {
      const count = usageCounts.get(candidate.id) ?? 0
      if (count < bestCount) {
        best = candidate
        bestCount = count
        if (count === 0) {
          break
        }
      }
    }
    autoAssignedByGroupId.set(groupId, best.id)
    result.set(groupId, best)
    usageCounts.set(best.id, (usageCounts.get(best.id) ?? 0) + 1)
  }

  return result
}
