import { empty, single } from 'spatialdock/core'
export function grid(n, rich = false) {
  const columns = n === 4 ? 2 : n === 12 ? 4 : 8
  const rows = n / columns,
    layout = single(1920, 960)
  layout.areas = Array.from({ length: n }, (_, i) => {
    const x = i % columns,
      y = Math.floor(i / columns)
    const a = empty(String(i), {
      left: (x * 1920) / columns,
      right: ((x + 1) * 1920) / columns,
      top: (y * 960) / rows,
      bottom: ((y + 1) * 960) / rows,
    })
    if (rich) a.content = 'editor'
    return a
  })
  return layout
}
