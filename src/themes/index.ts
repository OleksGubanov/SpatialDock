// Only built-in path data is interpreted as SVG. Hosts supply nodes via factories.
const paths = {
  grip: 'M7 4h.01M13 4h.01M7 10h.01M13 10h.01M7 16h.01M13 16h.01',
  empty: 'M3 4h14v12H3zM3 8h14M8 8v8',
  down: 'm6 8 4 4 4-4',
  collapse: 'M4 10h12',
  restore: 'M4 4h12v12H4z',
  maximize: 'M4 9V4h5m2 12h5v-5M4 4l4.5 4.5M16 16l-4.5-4.5',
  unmaximize: 'M8.5 3v5.5H3m14 3h-5.5V17M3 3l5.5 5.5M17 17l-5.5-5.5',
  focus: 'M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4M7 7h6v6H7z',
  exit: 'M8 4l-6 6 6 6M2 10h15',
  more: 'M4 10h.01M10 10h.01M16 10h.01',
  pins: 'm4 7 6 6 6-6',
  pin: 'm10 3 7 7-2 1-3 1-2 4-6-6 4-2 1-3zM7 13l-4 4',
  horizontal: 'M2 3h16v14H2zM2 10h16',
  vertical: 'M2 3h16v14H2zM10 3v14',
  detach: 'M9 4H3v13h13v-6M11 3h6v6m0-6-9 9',
  copy: 'M8 8h9v9H8zM4 13H3V3h10v1',
  close: 'm5 5 10 10M15 5 5 15',
  check: 'm3 10 5 5 9-10',
  search: 'M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0M13.5 13.5 18 18',
}
export type IconName = keyof typeof paths
export type IconFactory = (doc: Document) => Element
export function icon(name: IconName, doc: Document = document) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = doc.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 20 20')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', name === 'grip' || name === 'more' ? '2.8' : '1.65')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
export * from './appearance.js'
