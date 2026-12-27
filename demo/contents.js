// Blank views and one geometry inspector. This registry lives in the host, outside the library.
import { t } from './language.js'
const groups = [
  [
    'Основные',
    [
      ['map', 'Карта', 'M2 5l5-2 6 3 5-2v12l-5 2-6-3-5 2zM7 3v12M13 6v12'],
      ['notes', 'Заметки', 'M4 2h8l4 4v12H4zM12 2v5h4M7 10h6M7 14h4'],
      ['flags', 'Отметки', 'M4 18V3c5-3 7 4 13 0v8c-6 4-8-3-13 0'],
    ],
  ],
  [
    'Другие',
    [
      ['archive', 'Архив', 'M2 3h16v4H2zM4 7v10h12V7M8 10h4'],
      [
        'audio',
        'Аудио',
        'M7 15V4l10-2v11M7 15a2.5 2 0 1 1-5 0 2.5 2 0 1 1 5 0M17 13a2.5 2 0 1 1-5 0 2.5 2 0 1 1 5 0',
      ],
      ['media', 'Медиа', 'M2 4h16v12H2zM3 13l5-5 6 7M13 8h.1'],
    ],
  ],
  [
    'Расширенные представления',
    [
      ['library', 'Библиотека материалов проекта', 'M3 3v14h4V3zM10 4v13M13 4l4 12M3 7h4'],
      ['scene', 'Список сцен и переходов', 'M3 3h6v5H3zM11 13h6v4h-6zM5 8v7h6'],
      ['history', 'История изменений документа', 'M3 9a7 7 0 1 1 1 5M2 4v6h5M10 6v5l3 1'],
      ['preview', 'Просмотр образца', 'M2 4h16v12H2zM8 7l5 3-5 3z'],
      ['layers', 'Слои и параметры отображения', 'M2 6l8-4 8 4-8 4zM2 10l8 4 8-4M2 14l8 4 5-2.5'],
      ['timeline', 'Воспроизведение и анимация', 'M3 4v13M3 6h13v4H3M3 13h9v4H3M8 3v14'],
      [
        'links',
        'Связанные объекты',
        'M8 7l3-3a4 4 0 0 1 6 5l-4 4M12 13l-4 4a4 4 0 0 1-5-6l3-3M7 13l6-6',
      ],
    ],
  ],
  [
    'Инструменты',
    [
      ['measure', 'Линейка', 'M2 13L13 2l5 5L7 18zM6 9l3 3M9 6l2 2M12 3l3 3'],
      ['search', 'Поиск', 'M14 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0M12 12l6 6'],
      ['tasks', 'Задачи', 'M3 5l2 2 3-4M10 6h7M3 14l2 2 3-4M10 15h5'],
      ['time', 'Таймер', 'M17 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0M10 11l3-4M8 2h4M15 5l2-2'],
      ['color', 'Цвет', 'M13 3l4 4-9 9-5 1 1-5zM11 5l4 4M3 17h14'],
      ['geometry', 'Геометрия редактора', 'M2 3h16v14H2zM2 8h16M8 3v5M12 3v5'],
      ['text', 'Текст', 'M3 7V3h14v4M10 3v14M7 17h6'],
    ],
  ],
]
function graphic(doc, path) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 20 20')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('stroke-width', '1.55')
  const p = doc.createElementNS(svg.namespaceURI, 'path')
  p.setAttribute('d', path)
  svg.append(p)
  return svg
}
export const contents = groups.flatMap(([category, types]) =>
  types.map(([id, name, path]) => ({
    id,
    get name() {
      return t(name)
    },
    get category() {
      return t(category)
    },
    icon: (doc) => graphic(doc, path),
    fullArea: id === 'geometry',
    create: ({ doc }) => {
      const node = doc.createElement('div')
      if (id === 'geometry') node.className = 'geometry-editor'
      return node
    },
  })),
)
export const palette = {
  width: 772,
  sections: groups.map(([category], index) => ({
    get category() {
      return t(category)
    },
    column: [1, 1, 2, 3][index],
    row: index === 1 ? 2 : 1,
    rowSpan: index < 2 ? 1 : 2,
    weight: index === 2 ? 1.85 : 1,
    minWidth: index === 2 ? 235 : 134,
    preferredWidth: index === 2 ? 316 : 170,
    display: 'both',
  })),
}
