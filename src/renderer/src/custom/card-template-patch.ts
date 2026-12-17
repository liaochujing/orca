type TemplateNode = {
  el: string
  when?: string
  props?: Record<string, unknown>
  children?: TemplateNode[]
}

type TemplateJson = {
  vars?: Record<string, string>
  defs?: Record<string, TemplateNode>
}

function findNode(
  node: TemplateNode,
  match: (candidate: TemplateNode) => boolean
): TemplateNode | null {
  if (match(node)) {
    return node
  }
  for (const child of node.children ?? []) {
    const found = findNode(child, match)
    if (found) {
      return found
    }
  }
  return null
}

/**
 * Custom card layout: the compact agent marks join the title row instead of a second line, and the
 * screen badge sits beside the title status. Leaves the template untouched if upstream reshaped it.
 */
export function patchWorkspaceCardTemplate<T>(json: T): T {
  const template = structuredClone(json) as TemplateJson
  const vars = template.vars
  const identity = template.defs?.IdentityBlock
  if (!vars?.line2Agents || !identity) {
    return json
  }
  const trailing = findNode(
    identity,
    (node) =>
      node.el === 'Row' &&
      node.when === 'vars.newStyle' &&
      (node.children ?? []).some((child) => child.el === 'TitleStatus')
  )
  if (!trailing?.children) {
    return json
  }
  vars.titleAgents = vars.line2Agents
  vars.line2Agents = 'false'
  const statusIndex = trailing.children.findIndex((child) => child.el === 'TitleStatus')
  trailing.children.splice(
    statusIndex,
    0,
    { el: 'MergedScanIndicator' },
    {
      el: 'AgentMarkStack',
      when: 'vars.titleAgents',
      props: { hasHoverDetails: '=vars.hoverDetails && !ws.isRenaming' }
    },
    { el: 'ScreenBadge' }
  )
  // A card owned by another window draws only its window marker; the screen badge says which screen.
  const marker = findNode(
    identity,
    (node) =>
      node.el === 'Row' &&
      node.when === 'vars.hasWindowMarker' &&
      (node.children ?? []).some((child) => child.el === 'WindowMarkerIcon')
  )
  if (marker?.children) {
    marker.props = { ...marker.props, gap: 'sm' }
    marker.children.unshift({ el: 'ScreenBadge' })
  }
  return template as T
}
