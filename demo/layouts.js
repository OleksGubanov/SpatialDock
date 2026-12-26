import { empty } from '../dist/core/index.js'
const plans = {
  Single: [[0, 0, 12, 12]],
  Columns: [
    [0, 0, 6, 12],
    [6, 0, 12, 12],
  ],
  'T-junction': [
    [0, 0, 6, 12],
    [6, 0, 12, 6],
    [6, 6, 12, 12],
  ],
  Grid: [
    [0, 0, 6, 6],
    [6, 0, 12, 6],
    [0, 6, 6, 12],
    [6, 6, 12, 12],
  ],
  'Non-slicing': [
    [0, 0, 8, 4],
    [8, 0, 12, 8],
    [4, 8, 12, 12],
    [0, 4, 4, 12],
    [4, 4, 8, 8],
  ],
  Chain: [
    [0, 0, 3, 12],
    [3, 0, 6, 12],
    [6, 0, 9, 12],
    [9, 0, 12, 12],
  ],
}
export const names = Object.keys(plans)
export function preset(name) {
  return {
    version: 1,
    width: 1200,
    height: 840,
    areas: plans[name].map(([x, y, u, v], i) =>
      empty(
        String.fromCharCode(65 + i),
        { left: x * 100, top: y * 70, right: u * 100, bottom: v * 70 },
        name === 'Chain' ? { side: 'left', align: 'center' } : {},
      ),
    ),
  }
}
