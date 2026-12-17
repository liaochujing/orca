import { cn } from '@/lib/class-names'
import { useTerminalBorderCopy } from './terminal-border-copy'
import {
  parseTerminalBorderStyle,
  setTerminalBorderEffect,
  setTerminalBorderMode,
  useTerminalBorderStyle,
  type TerminalBorderDualEffect,
  type TerminalBorderMode,
  type TerminalBorderSingleEffect
} from './terminal-border-style'

const MODE_OPTIONS: readonly {
  readonly value: TerminalBorderMode
  readonly labelKey: 'borderModeOff' | 'borderModeSingle' | 'borderModeDual'
}[] = [
  { value: 'off', labelKey: 'borderModeOff' },
  { value: 'single', labelKey: 'borderModeSingle' },
  { value: 'dual', labelKey: 'borderModeDual' }
]

const SINGLE_EFFECT_OPTIONS: readonly {
  readonly value: TerminalBorderSingleEffect
  readonly labelKey: 'borderStyleTitanium' | 'borderStyleAurora'
}[] = [
  { value: 'titanium', labelKey: 'borderStyleTitanium' },
  { value: 'aurora', labelKey: 'borderStyleAurora' }
]

const DUAL_EFFECT_OPTIONS: readonly {
  readonly value: TerminalBorderDualEffect
  readonly labelKey: 'borderStyleDualTitanium' | 'borderStyleDualAurora' | 'borderStyleDualHybrid'
}[] = [
  { value: 'titanium', labelKey: 'borderStyleDualTitanium' },
  { value: 'aurora', labelKey: 'borderStyleDualAurora' },
  { value: 'hybrid', labelKey: 'borderStyleDualHybrid' }
]

/** Compact working-border style switcher rendered inside the pane actions (⋯) menu on Windows. */
export function TerminalBorderStyleMenuSection(): React.JSX.Element {
  const word = useTerminalBorderCopy()
  const activeStyle = useTerminalBorderStyle()
  const { mode, effect } = parseTerminalBorderStyle(activeStyle)

  return (
    <div
      className="px-2 py-1.5"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-2xs font-medium text-muted-foreground">{word('borderStyle')}</span>
      </div>
      <div
        role="radiogroup"
        aria-label={word('borderStyle')}
        className="flex items-center gap-1 rounded-md border border-border/70 bg-background/60 p-0.5"
      >
        {MODE_OPTIONS.map((option) => {
          const active = mode === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setTerminalBorderMode(option.value)}
              className={cn(
                'flex-1 cursor-pointer rounded-sm px-2 py-0.5 text-center text-3xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'bg-accent font-medium text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {word(option.labelKey)}
            </button>
          )
        })}
      </div>
      {mode !== 'off' ? (
        <div
          role="radiogroup"
          aria-label={word(mode === 'dual' ? 'borderDualEffect' : 'borderSingleEffect')}
          className="mt-1 flex items-center gap-1 rounded-md border border-border/70 bg-background/60 p-0.5"
        >
          {(mode === 'dual' ? DUAL_EFFECT_OPTIONS : SINGLE_EFFECT_OPTIONS).map((option) => {
            const active = effect === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTerminalBorderEffect(option.value)}
                className={cn(
                  'flex-1 cursor-pointer whitespace-nowrap rounded-sm px-1.5 py-0.5 text-center text-3xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {word(option.labelKey)}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
