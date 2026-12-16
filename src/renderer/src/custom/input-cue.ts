export function installInputCue() {
  const root = document.documentElement
  root.dataset.winDesk = ''
  let lastInput = 0
  let pending = false
  let lastPane: HTMLElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = () => {
    if (lastPane) {
      delete lastPane.dataset.inputCue
    }
    lastPane = null
  }
  function highlight(target: EventTarget | null) {
    if (!(target instanceof Element) || !document.hasFocus()) {
      return
    }
    const pane = target.closest<HTMLElement>('.terminal-pane-root .pane[data-leaf-id]')
    if (!pane || pane.closest('[inert]')) {
      return
    }
    clearTimeout(timer)
    clear()
    pane.dataset.inputCue = ''
    lastPane = pane
    timer = setTimeout(clear, 620)
    pending = false
  }
  function resume() {
    pending = true
    highlight(document.activeElement)
  }
  function focus(e: FocusEvent) {
    if (pending) {
      highlight(e.target)
    }
  }
  function input(e: KeyboardEvent) {
    if (
      e.repeat ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      ['Alt', 'Shift', 'Control', 'Meta'].includes(e.key)
    ) {
      return
    }
    const now = performance.now()
    if (pending || now - lastInput > 30000) {
      highlight(e.target)
    }
    lastInput = now
  }
  window.addEventListener('focus', resume)
  document.addEventListener('focusin', focus)
  window.addEventListener('keydown', input, true)
  return () => {
    window.removeEventListener('focus', resume)
    document.removeEventListener('focusin', focus)
    window.removeEventListener('keydown', input, true)
    clearTimeout(timer)
    clear()
    delete root.dataset.winDesk
  }
}
