import { useDeskCopy } from '@/custom/desktop-copy'
import { Check, Sparkles } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import {
  SPLIT_PANE_ACCENT_PALETTE,
  getManualSplitPaneColorId,
  setManualSplitPaneColorId,
  useSplitPaneColorVersion,
  type SplitPaneAccentColor
} from './split-pane-accent-colors'

function SplitPaneColorSwatchGrid({
  groupId,
  activeColorId,
  onPicked
}: {
  groupId: string
  activeColorId: string | null
  onPicked?: () => void
}): React.JSX.Element {
  const word = useDeskCopy()
  useSplitPaneColorVersion()
  const manualColorId = getManualSplitPaneColorId(groupId)
  const isAuto = manualColorId === null

  return (
    <div
      className="px-2 py-1.5"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-2xs font-medium text-muted-foreground">{word('border')}</span>
        <button
          type="button"
          onClick={() => {
            setManualSplitPaneColorId(groupId, null)
            onPicked?.()
          }}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-3xs font-medium transition-colors',
            isAuto
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          )}
          title={word('autoHelp')}
        >
          <Sparkles className="size-2.5" aria-hidden />
          <span>{word('auto')}</span>
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        {SPLIT_PANE_ACCENT_PALETTE.map((entry) => {
          const isManualSelected = manualColorId === entry.id
          const isEffectiveActive = activeColorId === entry.id
          return (
            <button
              key={entry.id}
              type="button"
              aria-label={`${word('border')} · ${word(entry.id)}`}
              aria-pressed={isManualSelected}
              title={word(entry.id)}
              onClick={() => {
                setManualSplitPaneColorId(groupId, entry.id)
                onPicked?.()
              }}
              className={cn(
                'relative flex size-5 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isManualSelected
                  ? 'border-foreground/80 ring-2 ring-foreground/20'
                  : isEffectiveActive
                    ? 'border-foreground/50'
                    : 'border-black/15 dark:border-white/20'
              )}
              style={{ backgroundColor: entry.light }}
            >
              {isManualSelected || (isAuto && isEffectiveActive) ? (
                <Check
                  className={cn(
                    'size-3 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]',
                    isAuto && 'opacity-75'
                  )}
                  strokeWidth={2.75}
                  aria-hidden
                />
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Compact color indicator dot in the split pane's header strip; click to assign a custom border color. */
export function SplitPaneColorDotButton({
  groupId,
  accent,
  isFocused
}: {
  groupId: string
  accent: SplitPaneAccentColor
  isFocused: boolean
}): React.JSX.Element {
  const word = useDeskCopy()
  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              data-split-pane-color-trigger=""
              aria-label={`${word('border')} · ${word(accent.id)}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
              className="group/color-dot my-auto ml-1.5 mr-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  'split-pane-accent-dot block rounded-full transition-transform duration-150 group-hover/color-dot:scale-125',
                  isFocused ? 'size-2.5' : 'size-2 opacity-80'
                )}
                aria-hidden
              />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {word('border')} · {word(accent.id)} · {word('pick')}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="bottom" sideOffset={4} className="min-w-0 p-0.5">
        <SplitPaneColorSwatchGrid groupId={groupId} activeColorId={accent.id} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Inline border color row rendered inside the split pane's Pane Actions (⋯) dropdown menu. */
export function SplitPaneColorMenuSection({
  groupId,
  activeColorId
}: {
  groupId: string
  activeColorId: string | null
}): React.JSX.Element {
  return <SplitPaneColorSwatchGrid groupId={groupId} activeColorId={activeColorId} />
}
