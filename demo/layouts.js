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
  'Multi-area': [
    [0, 0, 4, 9],
    [4, 0, 8, 6],
    [4, 6, 8, 9],
    [8, 0, 12, 2],
    [8, 2, 12, 9],
    [0, 9, 12, 12],
  ],
  Cascade: [
    [0, 0, 3, 3],
    [3, 0, 6, 7],
    [6, 0, 9, 3.4],
    [9, 0, 12, 7],
    [0, 3, 3, 10],
    [3, 7, 6, 10],
    [6, 3.4, 9, 10],
    [9, 7, 12, 10],
    [0, 10, 12, 12],
  ],
  Blocked: [
    [0, 0, 4, 1],
    [4, 0, 8, 1],
    [8, 0, 12, 1],
    [0, 1, 12, 12],
  ],
  Reflow: [
    [0, 0, 4, 6],
    [4, 0, 12, 7],
    [0, 6, 4, 11],
    [4, 7, 12, 11],
    [0, 11, 12, 12],
  ],
  Corners: [
    [0, 0, 6, 12],
    [6, 0, 12, 12],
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
        (name === 'Blocked' && i < 3) || (name === 'Reflow' && i > 0 && i < 4)
          ? { side: 'left' }
          : name === 'Corners'
            ? {
                style: {
                  cornerStyle: i ? 'filled' : 'folded',
                  corner: 18,
                  radius: 15,
                  cornerColor: [82, 157, 248, 0.9],
                },
              }
            : name === 'Chain'
              ? { side: 'left', align: 'center' }
              : {},
      ),
    ),
  }
}
