import type React from 'react'
import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import {
  SettingsBadge,
  SettingsSegmentedControl
} from '@/components/settings/form-controls/SettingsFormControls'
import { SettingsGroup } from '@/components/settings/section-layout/SettingsGroup'
import {
  matchesSettingsSearchInSection,
  useSettingsSectionSearchContext
} from '@/components/settings/section-layout/settings-section-search-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { getAgentCatalog, getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { useAppStateValue } from '@/store/retained-views/app-state-view'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import { isTuiAgent } from '../../../shared/agent-launch/catalog/tui-agent-config'
import {
  LAUNCH_COMMANDS_SETTINGS_SECTION_ID,
  getLaunchCommandsSearchEntry,
  launchCommandErrorCopyKey,
  launchCommandOsCopyKey,
  useLaunchCommandCopy
} from './launch-command-copy'
import {
  normalizeLaunchCommand,
  saveLaunchCommands,
  useLaunchCommands,
  type LaunchCommand,
  type LaunchCommandError,
  type LaunchCommandOs
} from './launch-commands'

type Draft = {
  label: string
  command: string
  agent: TuiAgent
  os: LaunchCommandOs
}

type EditorState = { mode: 'add'; draft: Draft } | { mode: 'edit'; id: string; draft: Draft } | null

const EMPTY_DRAFT: Draft = {
  label: '',
  command: '',
  agent: 'claude',
  os: 'any'
}

function LaunchCommandEditorForm({
  draft,
  error,
  onChange,
  onSave,
  onCancel
}: {
  draft: Draft
  error: LaunchCommandError | null
  onChange: (next: Draft) => void
  onSave: () => void
  onCancel: () => void
}): React.JSX.Element {
  const copy = useLaunchCommandCopy()
  const labelId = useId()
  const commandId = useId()
  const agentId = useId()
  const agents = getAgentCatalog()

  return (
    <form
      data-settings-row=""
      className="space-y-4 py-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={labelId}>{copy('nameLabel')}</Label>
        <Input
          id={labelId}
          value={draft.label}
          onChange={(event) => onChange({ ...draft, label: event.target.value })}
          placeholder="Claude C"
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={commandId}>{copy('commandLabel')}</Label>
        <Input
          id={commandId}
          value={draft.command}
          onChange={(event) => onChange({ ...draft, command: event.target.value })}
          placeholder="claude-c-skip"
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">{copy('commandHint')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={agentId}>{copy('iconLabel')}</Label>
          <Select
            value={draft.agent}
            onValueChange={(next) => {
              if (isTuiAgent(next)) {
                onChange({ ...draft, agent: next })
              }
            }}
          >
            <SelectTrigger id={agentId} size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <AgentIcon agent={agent.id} size={14} />
                    <span className="truncate">{agent.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{copy('iconHint')}</p>
        </div>
        <div className="space-y-1.5">
          <Label>{copy('osLabel')}</Label>
          <div>
            <SettingsSegmentedControl<LaunchCommandOs>
              size="sm"
              wrap
              ariaLabel={copy('osLabel')}
              value={draft.os}
              onChange={(os) => onChange({ ...draft, os })}
              options={[
                { value: 'any', label: copy('osAny') },
                { value: 'posix', label: copy('osPosix') },
                { value: 'win32', label: copy('osWin32') }
              ]}
            />
          </div>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {copy(launchCommandErrorCopyKey(error))}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm">
          {copy('save')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          {copy('cancel')}
        </Button>
      </div>
    </form>
  )
}

export function LaunchCommandSettings(): React.JSX.Element | null {
  const copy = useLaunchCommandCopy()
  const commands = useLaunchCommands()
  const query = useAppStateValue((state) => state.settingsSearchQuery)
  const sectionSearch = useSettingsSectionSearchContext()
  const [editor, setEditor] = useState<EditorState>(null)
  const [error, setError] = useState<LaunchCommandError | null>(null)

  const searchEntry = getLaunchCommandsSearchEntry()
  if (
    !matchesSettingsSearchInSection(
      query,
      {
        id: LAUNCH_COMMANDS_SETTINGS_SECTION_ID,
        title: searchEntry.title,
        description: searchEntry.description,
        keywords: searchEntry.keywords
      },
      sectionSearch
    )
  ) {
    return null
  }

  const startAdd = (): void => {
    setError(null)
    setEditor({ mode: 'add', draft: { ...EMPTY_DRAFT } })
  }

  const startEdit = (entry: LaunchCommand): void => {
    setError(null)
    setEditor({
      mode: 'edit',
      id: entry.id,
      draft: {
        label: entry.label,
        command: entry.command,
        agent: entry.agent,
        os: entry.os
      }
    })
  }

  const closeEditor = (): void => {
    setError(null)
    setEditor(null)
  }

  const updateDraft = (draft: Draft): void => {
    setError(null)
    setEditor((current) => (current ? { ...current, draft } : null))
  }

  const handleSave = (): void => {
    if (!editor) {
      return
    }
    const normalized = normalizeLaunchCommand({
      ...(editor.mode === 'edit' ? { id: editor.id } : {}),
      ...editor.draft
    })
    if (!normalized.ok) {
      setError(normalized.error)
      return
    }
    const next =
      editor.mode === 'edit'
        ? commands.map((entry) => (entry.id === editor.id ? normalized.value : entry))
        : [...commands, normalized.value]
    try {
      saveLaunchCommands(next)
      closeEditor()
    } catch {
      toast.error(copy('saveFailed'))
    }
  }

  const handleDelete = (id: string): void => {
    try {
      saveLaunchCommands(commands.filter((entry) => entry.id !== id))
      if (editor?.mode === 'edit' && editor.id === id) {
        closeEditor()
      }
    } catch {
      toast.error(copy('saveFailed'))
    }
  }

  return (
    <SettingsGroup
      id={LAUNCH_COMMANDS_SETTINGS_SECTION_ID}
      title={copy('sectionTitle')}
      description={copy('sectionDescription')}
      action={
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={editor !== null}
          onClick={startAdd}
        >
          <Plus className="size-3.5" />
          {copy('add')}
        </Button>
      }
    >
      {commands.length === 0 && editor === null ? (
        <div data-settings-row="" className="py-4 text-xs text-muted-foreground">
          {copy('empty')}
        </div>
      ) : null}
      {commands.map((entry) =>
        editor?.mode === 'edit' && editor.id === entry.id ? (
          <LaunchCommandEditorForm
            key={entry.id}
            draft={editor.draft}
            error={error}
            onChange={updateDraft}
            onSave={handleSave}
            onCancel={closeEditor}
          />
        ) : (
          <div
            key={entry.id}
            data-settings-row=""
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <AgentIcon agent={entry.agent} size={14} />
                <span className="truncate text-sm font-medium">{entry.label}</span>
                <SettingsBadge tone="muted">{getAgentLabel(entry.agent)}</SettingsBadge>
                <SettingsBadge>{copy(launchCommandOsCopyKey(entry.os))}</SettingsBadge>
              </div>
              <p className="truncate font-mono text-xs text-muted-foreground">{entry.command}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="xs" onClick={() => startEdit(entry)}>
                {copy('edit')}
              </Button>
              <Button
                type="button"
                variant="ghost-muted-destructive"
                size="xs"
                onClick={() => handleDelete(entry.id)}
              >
                {copy('delete')}
              </Button>
            </div>
          </div>
        )
      )}
      {editor?.mode === 'add' ? (
        <LaunchCommandEditorForm
          draft={editor.draft}
          error={error}
          onChange={updateDraft}
          onSave={handleSave}
          onCancel={closeEditor}
        />
      ) : null}
    </SettingsGroup>
  )
}
