import { translate } from './locale.js'
import { el, px, type Context, type PaletteSection } from './controls.js'

// Keep the legacy flat list when no section geometry is supplied. Only the
// container uses Grid. Dock rectangles and control strips never enter here.
export function sections(c: Context, grid: HTMLElement, names: string[], compact: boolean) {
  const specs = c.palette.sections ?? []
  const find = (name: string) => specs.find((section) => section.category === name)
  const order = (name: string) => find(name)?.order ?? specs.findIndex((s) => s.category === name)
  const sorted = [...names].sort(
    (a, b) => (find(a) ? order(a) : Infinity) - (find(b) ? order(b) : Infinity),
  )
  const tracks: { min: number; preferred: number; weight: number }[] = []
  const cell = (value?: number) => Math.max(1, Math.min(64, Math.round(value || 1)))
  function track(section: PaletteSection) {
    const column = cell(section.column) - 1,
      span = cell(section.columnSpan)
    for (let i = 0; i < column + span; i++) {
      const t = (tracks[i] ??= { min: 0, preferred: 0, weight: 0 })
      if (i >= column) {
        t.min = Math.max(t.min, (section.minWidth ?? 126) / span)
        t.preferred = Math.max(t.preferred, (section.preferredWidth ?? 0) / span)
        t.weight = Math.max(t.weight, (section.weight ?? 1) / span)
      }
    }
  }
  for (const s of specs) track(s)
  const available = grid.clientWidth - 6
  const minimum = tracks.reduce((sum, t) => sum + t.min, 0) + Math.max(0, tracks.length - 1) * 8
  const stacked = compact || available < minimum
  const floor = tracks.reduce((sum, t) => sum + Math.max(0, t.preferred - t.min), 0)
  const percent = floor ? Math.min(1, Math.max(0, available - minimum) / floor) : 0
  grid.style.gridTemplateColumns = stacked
    ? 'minmax(0,1fr)'
    : tracks
        .map(
          (t) =>
            'minmax(' +
            px(t.min + Math.max(0, t.preferred - t.min) * percent) +
            ',' +
            (t.weight || 1) +
            'fr)',
        )
        .join(' ')
  grid.classList.add('sd-sections')
  const taken = new Set<string>()
  return sorted.map((name) => {
    const spec = find(name)
    const node = el(c.doc, 'section', 'sd-section')
    node.dataset.category = name
    node.setAttribute('aria-label', name || translate(c.locale, 'Содержимое'))
    if (spec && !stacked) {
      const col = cell(spec.column),
        row = cell(spec.row),
        w = cell(spec.columnSpan),
        h = cell(spec.rowSpan)
      const cells = []
      for (let x = col; x < col + w; x++) for (let y = row; y < row + h; y++) cells.push(x + '/' + y)
      if (!cells.some((key) => taken.has(key))) {
        cells.forEach((key) => taken.add(key))
        node.style.gridColumn = col + ' / span ' + w
        node.style.gridRow = row + ' / span ' + h
      }
    }
    grid.append(node)
    return { name, node, display: spec?.display ?? c.palette.display }
  })
}
