// Pure geometry helper for constant linear perimeter speed on CSS conic-gradient borders.
// Computes a ResizeObserver-updated `linear(...)` timing function (zero per-frame JS / rAF).

export type CenterlineRectGeometry = {
  readonly cw: number
  readonly ch: number
  readonly hx: number
  readonly hy: number
  readonly cr: number
  readonly halfTop: number
  readonly cornerArc: number
  readonly halfSide: number
  readonly quadrantLen: number
  readonly perimeter: number
}

export function resolveCenterlineRect(
  width: number,
  height: number,
  borderRadius = 8,
  borderWidth = 1.5
): CenterlineRectGeometry {
  const bw = Number.isFinite(borderWidth) && borderWidth >= 0 ? borderWidth : 1.5
  const cw = Math.max(2, width - bw)
  const ch = Math.max(2, height - bw)
  const hx = cw / 2
  const hy = ch / 2
  const cr = Math.max(0, Math.min(borderRadius - bw / 2, Math.min(hx, hy)))
  const halfTop = Math.max(0, hx - cr)
  const cornerArc = (Math.PI / 2) * cr
  const halfSide = Math.max(0, hy - cr)
  const quadrantLen = halfTop + cornerArc + halfSide
  return {
    cw,
    ch,
    hx,
    hy,
    cr,
    halfTop,
    cornerArc,
    halfSide,
    quadrantLen,
    perimeter: 4 * quadrantLen
  }
}

export function computeRoundedRectPerimeter(
  width: number,
  height: number,
  borderRadius = 8,
  borderWidth = 1.5
): number {
  return resolveCenterlineRect(width, height, borderRadius, borderWidth).perimeter
}

// Quadrant-1 arc distance q in [0, quadrantLen] -> polar angle in [0, pi/2] (0 = 12 o'clock).
function quadrantArcToAngleRad(q: number, geom: CenterlineRectGeometry): number {
  const { hx, hy, cr, halfTop, cornerArc, quadrantLen } = geom
  if (quadrantLen <= 0) {
    return 0
  }
  const clamped = Math.max(0, Math.min(quadrantLen, q))
  let x: number
  let y: number
  if (clamped <= halfTop) {
    x = clamped
    y = -hy
  } else if (clamped <= halfTop + cornerArc && cr > 0) {
    const alpha = (clamped - halfTop) / cr
    x = hx - cr + cr * Math.sin(alpha)
    y = -(hy - cr) - cr * Math.cos(alpha)
  } else {
    const v = clamped - halfTop - cornerArc
    x = hx
    y = -(hy - cr) + v
  }
  return Math.atan2(x, -y)
}

/** Map normalized clockwise perimeter progress `u in [0, 1]` to CSS conic angle in `[0, 360]`. */
export function perimeterFractionToAngleDeg(
  u: number,
  width: number,
  height: number,
  borderRadius = 8,
  borderWidth = 1.5
): number {
  if (u <= 0) {
    return 0
  }
  if (u >= 1) {
    return 360
  }
  const geom = resolveCenterlineRect(width, height, borderRadius, borderWidth)
  const Q = geom.quadrantLen
  let rad: number
  if (u <= 0.25) {
    rad = quadrantArcToAngleRad(4 * u * Q, geom)
  } else if (u <= 0.5) {
    rad = Math.PI - quadrantArcToAngleRad((2 - 4 * u) * Q, geom)
  } else if (u <= 0.75) {
    rad = Math.PI + quadrantArcToAngleRad((4 * u - 2) * Q, geom)
  } else {
    rad = 2 * Math.PI - quadrantArcToAngleRad((4 - 4 * u) * Q, geom)
  }
  return (rad * 180) / Math.PI
}

/** Inverse map: CSS conic angle `[0, 360]` -> arc-length position in pixels along the centerline. */
export function angleDegToPerimeterPx(
  angleDeg: number,
  width: number,
  height: number,
  borderRadius = 8,
  borderWidth = 1.5
): number {
  const geom = resolveCenterlineRect(width, height, borderRadius, borderWidth)
  const L = geom.perimeter
  if (angleDeg <= 0) {
    return 0
  }
  if (angleDeg >= 360) {
    return L
  }
  let lo = 0
  let hi = 1
  for (let i = 0; i < 42; i++) {
    const mid = 0.5 * (lo + hi)
    if (perimeterFractionToAngleDeg(mid, width, height, borderRadius, borderWidth) < angleDeg) {
      lo = mid
    } else {
      hi = mid
    }
  }
  return 0.5 * (lo + hi) * L
}

/**
 * Build a pure CSS `linear(...)` timing function mapping uniform time `t in [0, 1]`
 * to polar angle fraction `phi(t * L) / 360deg` so border highlights move at constant linear speed.
 */
export function buildUniformPerimeterLinearEasing(
  width: number,
  height: number,
  borderRadius = 8,
  borderWidth = 1.5,
  quadrantSteps = 24
): string {
  if (!(width > 0 && height > 0)) {
    return 'linear'
  }
  const stepsPerQuad = Math.max(8, Math.round(quadrantSteps))
  const totalSteps = stepsPerQuad * 4
  const geom = resolveCenterlineRect(width, height, borderRadius, borderWidth)
  const Q = geom.quadrantLen
  const invTwoPi = 1 / (2 * Math.PI)

  const q1 = new Float64Array(stepsPerQuad + 1)
  q1[0] = 0
  q1[stepsPerQuad] = 0.25
  for (let i = 1; i < stepsPerQuad; i++) {
    q1[i] = quadrantArcToAngleRad((i / stepsPerQuad) * Q, geom) * invTwoPi
  }

  const values: string[] = ['0']
  for (let i = 1; i < totalSteps; i++) {
    let turn: number
    if (i <= stepsPerQuad) {
      turn = q1[i]!
    } else if (i <= 2 * stepsPerQuad) {
      turn = 0.5 - q1[2 * stepsPerQuad - i]!
    } else if (i <= 3 * stepsPerQuad) {
      turn = 0.5 + q1[i - 2 * stepsPerQuad]!
    } else {
      turn = 1 - q1[4 * stepsPerQuad - i]!
    }
    values.push(Number(turn.toFixed(5)).toString())
  }
  values.push('1')
  return `linear(${values.join(', ')})`
}

/**
 * Keep `--win-frame-stroke` (for flush split-border alignment) and `--win-sweep-easing`
 * (for constant linear perimeter speed) in sync with pane size on both split and single frames.
 */
export function observeUniformFrameSweep(frame: HTMLElement, fallbackRadius = 8): () => void {
  const strokeVar = '--win-frame-stroke'
  const easingVar = '--win-sweep-easing'
  let lastKey = ''

  const sync = (): void => {
    const rect = frame.getBoundingClientRect()
    if (!(rect.width > 4 && rect.height > 4)) {
      return
    }
    const cs = getComputedStyle(frame)
    const isSplit = frame.hasAttribute('data-split-group')
    const strokeCss = isSplit ? cs.borderTopWidth : '0px'
    const strokePx = isSplit ? Number.parseFloat(strokeCss) || 1.5 : 1.5
    const radiusPx = isSplit
      ? Number.parseFloat(cs.borderTopLeftRadius) || fallbackRadius
      : Math.max(0, fallbackRadius - 1.5)

    // Quantize to 0.5px to avoid subpixel ResizeObserver churn.
    const qW = Math.round(rect.width * 2) / 2
    const qH = Math.round(rect.height * 2) / 2
    const key = `${qW}x${qH}:${strokeCss}:${radiusPx}`
    if (key === lastKey) {
      return
    }
    lastKey = key

    if (isSplit && frame.style.getPropertyValue(strokeVar) !== strokeCss) {
      frame.style.setProperty(strokeVar, strokeCss)
    }
    frame.style.setProperty(
      easingVar,
      buildUniformPerimeterLinearEasing(qW, qH, radiusPx, strokePx, 24)
    )
  }

  sync()
  const observer = new ResizeObserver(sync)
  observer.observe(frame)

  return () => {
    observer.disconnect()
    frame.style.removeProperty(strokeVar)
    frame.style.removeProperty(easingVar)
  }
}
