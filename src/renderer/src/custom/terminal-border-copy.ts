import { getIntlLocale } from '@/i18n/i18n'
import { useIntlLocale } from '@/i18n/use-translate'

const entries = {
  borderStyle: ['运行边框流光', 'Working border glow'],
  borderStyleDesc: [
    'Agent 运行时沿可见终端边框匀速巡航的流光样式，支持单流转与对称双流转。',
    'Constant-speed border glow shown around visible terminals while an agent is running.'
  ],
  borderModeOff: ['关闭', 'Off'],
  borderModeSingle: ['单流转', 'Single'],
  borderModeDual: ['双流转', 'Dual'],
  borderModeOffDesc: [
    '关闭运行中流光，仅保留静态边框以及等待/完成提示。',
    'Hide the running border glow while keeping static borders and waiting/done cues.'
  ],
  borderModeSingleDesc: [
    '单道流光沿可见终端边框匀速巡航。',
    'A single constant-speed glow travels around visible working terminals.'
  ],
  borderModeDualDesc: [
    '两道流光在对称两侧（0° 与 180°）同步匀速巡航，支持同效或混合效果。',
    'Two symmetric streams orbit opposite edges at constant speed, matching or hybrid.'
  ],
  borderSingleEffect: ['单流转效果', 'Single stream style'],
  borderDualEffect: ['双流转效果', 'Dual stream style'],
  borderStyleTitanium: ['钛金棱镜', 'Titanium Prism'],
  borderStyleAurora: ['极光玻影', 'Aurora Glass'],
  borderStyleDualTitanium: ['双钛金', 'Dual Titanium'],
  borderStyleDualAurora: ['双极光', 'Dual Aurora'],
  borderStyleDualHybrid: ['钛金 + 极光', 'Titanium + Aurora'],
  borderStyleTitaniumDesc: [
    '阳极金属倒角折光与内缘冷光，白底与深色主题均具金属质感。',
    'Anodized metallic chamfer reflection with subtle inner glass refraction.'
  ],
  borderStyleAuroraDesc: [
    '液态玻璃连续流光环与对侧柔光余芒，轻盈通透。',
    'Continuous liquid-glass aurora ring with a gentle opposite harmonic glow.'
  ],
  borderStyleDualTitaniumDesc: [
    '对称双道阳极金属倒角折光与内缘冷光（C2 + C2）。',
    'Twin symmetric anodized metallic chamfer streams with inner glass rim refraction (C2 + C2).'
  ],
  borderStyleDualAuroraDesc: [
    '对称双道满强度 OKLCH 液态玻璃极光环（H2 + H2）。',
    'Twin full-strength OKLCH liquid-glass aurora streams orbiting opposite edges (H2 + H2).'
  ],
  borderStyleDualHybridDesc: [
    '一侧钛金棱镜、对侧极光玻影对称混搭匀速巡航（C2 + H2）。',
    'Titanium Prism paired with opposite Aurora Glass in a symmetric constant-speed orbit (C2 + H2).'
  ]
} as const

export type TerminalBorderWord = keyof typeof entries

export function terminalBorderCopy(key: TerminalBorderWord): string {
  return entries[key][getIntlLocale().startsWith('zh') ? 0 : 1]
}

export function useTerminalBorderCopy(): (key: TerminalBorderWord) => string {
  const index = useIntlLocale().startsWith('zh') ? 0 : 1
  return (key) => entries[key][index]
}
