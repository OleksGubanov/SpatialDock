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
// Token, default, minimum, manual maximum, slider maximum (CSS pixels, except notchAngle in degrees).
export const sizes = {
  radius: ['dock-radius', 3, 0, 512, 120],
  interactiveMinimum: ['interactive-minimum', 32, 0, 512, 120],
  border: ['border-width', 1, 0, 64, 12],
  gutter: ['gap', 4, 0, 128, 24],
  corner: ['corner-size', 9, 0, 256, 48],
  cornerGap: ['corner-clearance', 0, 0, 256, 48],
  cornerRadius: ['corner-rounding', 0, 0, 256, 48],
  cornerHit: ['corner-hit-size', 15, 4, 128, 32],
  edgeHit: ['edge-hit-size', 8, 1, 128, 32],
  notchDepth: ['notch-depth', 32, 0, 256, 64],
  notchRadius: ['radius', 10, 0, 256, 64],
  notchAngle: ['notch-angle', 10, 0, 45, 45],
  strip: ['collapsed-thickness', 36, 0, 512, 120],
  iconSize: ['icon-size', 15, 6, 96, 32],
} as const
export const orientations = ['rotated', 'clockwise', 'counterclockwise', 'horizontal', 'icon'] as const
export type Dimensions = Partial<Record<keyof typeof sizes, number>>
export interface Appearance {
  cornerStyle?: 'external' | 'integrated' | 'double-stroke'
  vertical?: (typeof orientations)[number]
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
  return (
    'rgba(' +
    Array.from(value)
      .map((n, i) => limit(n, 0, i === 3 ? 1 : 255))
      .join(',') +
    ')'
  )
}
// Clear missing overrides so a reset returns to the stylesheet and host variables.
export function appearanceRules(config: Appearance) {
  const rules = new Map<string, string>()
  if (
    config.cornerStyle !== undefined &&
    !['external', 'integrated', 'double-stroke'].includes(config.cornerStyle)
  )
    throw Error('Неизвестный вид уголка')
  if (config.vertical !== undefined && !orientations.includes(config.vertical))
    throw Error('Неизвестное направление текста')
  rules.set('--sd-corner-background', config.cornerColor ? color(config.cornerColor) : '')
  for (const key of Object.keys(sizes) as (keyof typeof sizes)[]) {
    const [token, , min, max] = sizes[key],
      value = config.sizes?.[key]
    rules.set(
      '--sd-' + token,
      value === undefined
        ? ''
        : Math.round(limit(value, min, max)) + (key === 'notchAngle' ? 'deg' : 'px'),
    )
  }
  for (const op of operations) {
    const effect = config.effects?.[op]
    const prefix = '--sd-' + op + '-'
    const accent = op === 'invalid' ? '--sd-invalid-color' : '--sd-preview-color'
    rules.set(
      prefix + 'stroke',
      effect?.strokeWidth === undefined ? '' : limit(effect.strokeWidth, 1, 64) + 'px',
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
