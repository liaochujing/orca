import { describe, expect, it } from 'vitest'
import {
  angleDegToPerimeterPx,
  buildUniformPerimeterLinearEasing,
  computeRoundedRectPerimeter,
  perimeterFractionToAngleDeg
} from './uniform-border-sweep'
import {
  parseTerminalBorderStyle,
  withTerminalBorderEffect,
  withTerminalBorderMode
} from './terminal-border-style'

function evalCssLinearEasing(easing: string, t: number): number {
  const match = /^linear\((.+)\)$/.exec(easing.trim())
  if (!match) {
    return t
  }
  const stops = match[1]!.split(',').map((s) => Number(s.trim()))
  const n = stops.length - 1
  if (n <= 0) {
    return t
  }
  const scaled = Math.max(0, Math.min(1, t)) * n
  const idx = Math.min(n - 1, Math.floor(scaled))
  const frac = scaled - idx
  return stops[idx]! + (stops[idx + 1]! - stops[idx]!) * frac
}

describe('uniform-border-sweep geometry invariants', () => {
  it('computes exact rounded-rectangle centerline perimeter and 4-quadrant symmetry', () => {
    // 1000x310 outer, 1.5px border -> 998.5x308.5 centerline, cr = 7.25
    const expectedPerimeter = 2 * (998.5 + 308.5) - 8 * 7.25 + 2 * Math.PI * 7.25
    expect(computeRoundedRectPerimeter(1000, 310, 8, 1.5)).toBeCloseTo(expectedPerimeter, 6)

    // Cardinal anchors and 180-degree central symmetry (keeps opposite aurora harmonic uniform too).
    expect(perimeterFractionToAngleDeg(0, 1000, 310)).toBe(0)
    expect(perimeterFractionToAngleDeg(0.25, 1000, 310)).toBeCloseTo(90, 6)
    expect(perimeterFractionToAngleDeg(0.5, 1000, 310)).toBeCloseTo(180, 6)
    expect(perimeterFractionToAngleDeg(0.75, 1000, 310)).toBeCloseTo(270, 6)
    expect(perimeterFractionToAngleDeg(1, 1000, 310)).toBe(360)

    for (const u of [0.05, 0.13, 0.21, 0.37, 0.44]) {
      const a1 = perimeterFractionToAngleDeg(u, 1000, 310)
      const a2 = perimeterFractionToAngleDeg(u + 0.5, 1000, 310)
      expect(a2 - a1).toBeCloseTo(180, 6)
      const roundTrip = angleDegToPerimeterPx(a1, 1000, 310) / expectedPerimeter
      expect(roundTrip).toBeCloseTo(u, 6)
    }
  })

  it.each([
    { label: '3.2:1 wide single pane', w: 1000, h: 310, rawRatioMin: 8 },
    { label: '2:1 normal split pane', w: 460, h: 230, rawRatioMin: 3.5 },
    { label: '1:2 tall split pane', w: 240, h: 460, rawRatioMin: 3.5 }
  ])('keeps linear perimeter speed uniform on $label ($w x $h)', ({ w, h, rawRatioMin }) => {
    const easing = buildUniformPerimeterLinearEasing(w, h, 8, 1.5, 24)
    expect(easing.startsWith('linear(0,')).toBe(true)
    expect(easing.endsWith(', 1)')).toBe(true)

    const L = computeRoundedRectPerimeter(w, h, 8, 1.5)
    const measureRatio = (
      timing: string,
      samples: number
    ): { ratio: number; maxPosErrPx: number } => {
      let minStep = Number.POSITIVE_INFINITY
      let maxStep = 0
      let maxPosErrPx = 0
      let prevS = 0
      for (let i = 1; i <= samples; i++) {
        const u = i / samples
        const angleDeg = evalCssLinearEasing(timing, u) * 360
        const s = angleDegToPerimeterPx(angleDeg, w, h, 8, 1.5)
        const ds = s - prevS
        minStep = Math.min(minStep, ds)
        maxStep = Math.max(maxStep, ds)
        maxPosErrPx = Math.max(maxPosErrPx, Math.abs(s - u * L))
        prevS = s
      }
      return { ratio: maxStep / minStep, maxPosErrPx }
    }

    // Raw angular `linear` exhibits massive slowdown at wide-edge midpoints.
    const raw = measureRatio('linear', 64)
    expect(raw.ratio).toBeGreaterThan(rawRatioMin)

    // Compensated `linear(...)` keeps off-knot step ratio within 3.5% and absolute tracking within 1px.
    const offKnot = measureRatio(easing, 64)
    expect(offKnot.ratio).toBeLessThan(1.035)
    expect(offKnot.maxPosErrPx).toBeLessThan(1)

    // On-knot 32-interval tracking is within 0.2% across the entire perimeter.
    const onKnot = measureRatio(easing, 32)
    expect(onKnot.ratio).toBeLessThan(1.002)

    // Opposite 180-degree dual-stream peak moves at identical constant linear velocity by central symmetry.
    let minOppStep = Number.POSITIVE_INFINITY
    let maxOppStep = 0
    let prevOppS = L / 2
    for (let i = 1; i <= 32; i++) {
      const oppAngle = (evalCssLinearEasing(easing, i / 32) * 360 + 180) % 360
      const oppS = oppAngle === 0 ? L : angleDegToPerimeterPx(oppAngle, w, h, 8, 1.5)
      let ds = oppS - prevOppS
      if (ds < -L / 2) {
        ds += L
      }
      minOppStep = Math.min(minOppStep, ds)
      maxOppStep = Math.max(maxOppStep, ds)
      prevOppS = oppS
    }
    expect(maxOppStep / minOppStep).toBeLessThan(1.002)
  })

  it('falls back to plain linear on degenerate dimensions', () => {
    expect(buildUniformPerimeterLinearEasing(0, 200)).toBe('linear')
    expect(buildUniformPerimeterLinearEasing(300, -10)).toBe('linear')
  })

  it('splits and transitions single, dual, and off border style states cleanly', () => {
    expect(parseTerminalBorderStyle('titanium')).toEqual({ mode: 'single', effect: 'titanium' })
    expect(parseTerminalBorderStyle('aurora')).toEqual({ mode: 'single', effect: 'aurora' })
    expect(parseTerminalBorderStyle('dual-titanium')).toEqual({ mode: 'dual', effect: 'titanium' })
    expect(parseTerminalBorderStyle('dual-aurora')).toEqual({ mode: 'dual', effect: 'aurora' })
    expect(parseTerminalBorderStyle('dual-hybrid')).toEqual({ mode: 'dual', effect: 'hybrid' })
    expect(parseTerminalBorderStyle('off')).toEqual({ mode: 'off', effect: 'titanium' })

    expect(withTerminalBorderMode('titanium', 'dual')).toBe('dual-titanium')
    expect(withTerminalBorderMode('aurora', 'dual')).toBe('dual-aurora')
    expect(withTerminalBorderMode('dual-titanium', 'single')).toBe('titanium')
    expect(withTerminalBorderMode('dual-aurora', 'single')).toBe('aurora')
    expect(withTerminalBorderMode('dual-hybrid', 'single')).toBe('titanium')
    expect(withTerminalBorderMode('dual-hybrid', 'off')).toBe('off')

    expect(withTerminalBorderEffect('dual-titanium', 'hybrid')).toBe('dual-hybrid')
    expect(withTerminalBorderEffect('dual-hybrid', 'aurora')).toBe('dual-aurora')
    expect(withTerminalBorderEffect('titanium', 'aurora')).toBe('aurora')
    expect(withTerminalBorderEffect('aurora', 'hybrid')).toBe('titanium')
  })
})
