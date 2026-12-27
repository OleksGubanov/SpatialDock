import { horizontal, type ControllerPosition, type Rect, type Side } from '../core/index.js'

export interface ContentGeometry {
  id: string
  host: HTMLElement
  width: number
  height: number
  preview: boolean
  collapsed: boolean
  safeInsets: Rect
  safeRect: Rect
  controllerRect: Rect | null
  availableRegions: Rect[]
  controller:
    | (ControllerPosition & {
        mode: 'full' | 'compact' | 'minimal' | 'unified'
        expandedPosition: ControllerPosition
        collapsedPosition: ControllerPosition
        expandedAlternate?: ControllerPosition
        collapsedAlternate?: ControllerPosition
      })
    | null
}

// Placement is recorded during draw. No viewport coordinates or transform
// inversion, and no extra reads of descendant DOM during a resize.
export interface PlacementInfo {
  controller: ContentGeometry['controller']
  occupied: Rect | null
  collapsed: boolean
  corner: number
  edge: number
  shape: string
  away?: boolean
}

export function contentGeometry(
  id: string,
  host: HTMLElement,
  preview: boolean,
  p: PlacementInfo,
): ContentGeometry {
  const width = host.clientWidth,
    height = host.clientHeight
  const bounds = { left: 0, top: 0, right: width, bottom: height }
  const { collapsed, occupied, controller } = p
  const safeRect = { ...bounds }
  const availableRegions: Rect[] = []
  let controllerRect: Rect | null = null
  const nonEmpty = (r: Rect) => r.left < r.right && r.top < r.bottom
  if (!width || !height || collapsed || p.away) {
    safeRect.right = safeRect.bottom = 0
  } else if (controller && occupied) {
    const r = {
      left: Math.max(0, occupied.left),
      top: Math.max(0, occupied.top),
      right: Math.min(width, occupied.right),
      bottom: Math.min(height, occupied.bottom),
    }
    if (nonEmpty(r)) {
      controllerRect = r
      const side = controller.side
      const wide = horizontal(side)
      const start: Side = wide ? 'left' : 'top',
        end: Side = wide ? 'right' : 'bottom'
      const strip = { ...bounds }
      switch (side) {
        case 'top':
          safeRect.top = strip.bottom = r.bottom
          break
        case 'bottom':
          safeRect.bottom = strip.top = r.top
          break
        case 'left':
          safeRect.left = strip.right = r.right
          break
        case 'right':
          safeRect.right = strip.left = r.left
          break
      }
      // The opposite corners and boundary handles also intercept clicks
      // inside the host. Reserve them on the exposed sides of the safe box.
      const margin = Math.min(p.corner, Math.floor((bounds[end] - bounds[start]) / 2))
      safeRect[start] += margin
      safeRect[end] -= margin
      const near = wide ? 'top' : 'left',
        far = wide ? 'bottom' : 'right'
      safeRect[near] = Math.min(safeRect[far], Math.max(safeRect[near], p.edge))
      safeRect[far] = Math.max(safeRect[near], Math.min(safeRect[far], bounds[far] - p.edge))
      // Keep widgets clear of the permanent corner and resize targets.
      strip[start] += p.corner
      strip[end] -= p.corner
      strip.left = Math.max(strip.left, p.edge)
      strip.top = Math.max(strip.top, p.edge)
      strip.right = Math.min(strip.right, width - p.edge)
      strip.bottom = Math.min(strip.bottom, height - p.edge)
      for (const extra of [
        { ...strip, [end]: Math.min(strip[end], r[start]) },
        { ...strip, [start]: Math.max(strip[start], r[end]) },
      ])
        if (nonEmpty(extra)) availableRegions.push(extra)
    }
  }
  const safeInsets = {
    left: safeRect.left,
    top: safeRect.top,
    right: width - safeRect.right,
    bottom: height - safeRect.bottom,
  }
  return {
    id,
    host,
    width,
    height,
    preview,
    collapsed,
    safeInsets,
    safeRect,
    controllerRect,
    availableRegions,
    controller: controller && structuredClone(controller),
  }
}
