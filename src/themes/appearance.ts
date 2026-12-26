export const operations = ['resize', 'move', 'split', 'join', 'invalid'] as const
export type Operation = (typeof operations)[number]
export type RGBA = readonly [number, number, number, number]
export interface Effect {
  outline: boolean
  fill: boolean
  outlineColor: RGBA
  fillColor: RGBA
  strokeWidth: number
}
export const sizes = {
  radius: ['dock-radius', 3, 0, 18],
  border: ['border-width', 1, 0, 5],
  gutter: ['gap', 4, 0, 16],
  corner: ['corner-size', 9, 4, 18],
  cornerHit: ['corner-hit-size', 15, 10, 30],
  edgeHit: ['edge-hit-size', 8, 2, 20],
  notchDepth: ['notch-depth', 32, 26, 64],
  notchRadius: ['radius', 10, 0, 20],
  strip: ['collapsed-thickness', 36, 26, 120],
} as const
export type Dimensions = Partial<Record<keyof typeof sizes, number>>
export interface Appearance {
  cornerStyle?: 'folded' | 'filled'
  cornerColor?: RGBA
  sizes?: Dimensions
  effects?: Partial<Record<Operation, Partial<Effect>>>
}
export function defaultEffect(key: Operation, theme: 'light' | 'dark'): Effect {
  const rgb =
    key === 'invalid'
      ? theme === 'dark'
        ? ([255, 147, 154] as const)
        : ([187, 50, 55] as const)
      : theme === 'dark'
        ? ([128, 178, 255] as const)
        : ([36, 110, 222] as const)
  return {
    outline: true,
    fill: key !== 'resize',
    outlineColor: [...rgb, 1],
    fillColor: [...rgb, 0.12],
    strokeWidth: key === 'resize' ? 3 : 2,
  }
}
function limit(n: number, lo: number, hi: number) {
  if (!Number.isFinite(n)) throw new Error('Размеры и цвета должны быть конечными числами')
  return Math.max(lo, Math.min(hi, n))
}
export function color(value: RGBA) {
  if (!Array.isArray(value) || value.length !== 4) throw new Error('Нужны четыре канала RGBA')
  return 'rgba(' + value.map((n, i) => limit(n, 0, i === 3 ? 1 : 255)).join(',') + ')'
}
// Clear missing overrides so a reset returns to the stylesheet and host variables.
export function appearanceRules(config: Appearance) {
  const rules = new Map<string, string>()
  if (config.cornerStyle !== undefined && !['folded', 'filled'].includes(config.cornerStyle))
    throw Error('Неизвестный вид уголка')
  rules.set('--sd-corner-background', config.cornerColor ? color(config.cornerColor) : '')
  for (const key of Object.keys(sizes) as (keyof typeof sizes)[]) {
    const [token, , min, max] = sizes[key],
      value = config.sizes?.[key]
    rules.set('--sd-' + token, value === undefined ? '' : Math.round(limit(value, min, max)) + 'px')
  }
  for (const op of operations) {
    const effect = config.effects?.[op]
    const prefix = '--sd-' + op + '-'
    const accent = op === 'invalid' ? '--sd-invalid-color' : '--sd-preview-color'
    rules.set(
      prefix + 'stroke',
      effect?.strokeWidth === undefined ? '' : limit(effect.strokeWidth, 1, 12) + 'px',
    )
    rules.set(
      prefix + 'outline',
      effect?.outline === false ? 'transparent' : effect?.outlineColor ? color(effect.outlineColor) : '',
    )
    rules.set(
      prefix + 'fill',
      effect?.fill === false
        ? 'transparent'
        : effect?.fill === undefined && op === 'resize'
          ? 'transparent'
          : effect?.fillColor
            ? color(effect.fillColor)
            : effect?.fill === true
              ? 'color-mix(in srgb, var(' + accent + ') 12%, transparent)'
              : '',
    )
  }
  return rules
}
