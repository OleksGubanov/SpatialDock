import { px } from './controls.js'

// The controller has already been measured by notch(). Keep its exact collapsed
// labels, dimensions and pin overflow while the underlying frames change.
export class FlyingControl {
  private readonly copy: HTMLElement
  private readonly dx: number
  private readonly dy: number
  constructor(
    private plane: HTMLElement,
    handle: HTMLElement,
    x: number,
    y: number,
  ) {
    const original = handle.closest<HTMLElement>('.sd-notch')!
    const root = plane.getBoundingClientRect()
    const bounds = original.getBoundingClientRect()
    this.dx = x - ((bounds.left - root.left) * plane.offsetWidth) / root.width
    this.dy = y - ((bounds.top - root.top) * plane.offsetHeight) / root.height
    const copy = (this.copy = original.cloneNode(true) as HTMLElement)
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    copy.classList.add('sd-flight')
    // Detached until drop. Close only our silhouette, never a host icon.
    const outline = copy.querySelector<SVGSVGElement>(':scope > .sd-path')!
    outline.querySelector('path')!.setAttribute('d', outline.dataset.detached!)
    plane.dataset.carry = ''
    for (const node of copy.querySelectorAll('[id]')) node.removeAttribute('id')
    const css = plane.ownerDocument.defaultView!.getComputedStyle(original)
    for (const token of [
      'notch',
      'frame-line',
      'border-width',
      'control-gap',
      'hit',
      'icon-size',
      'handle-size',
      'text-color',
      'muted',
      'active-color',
      'active-bg',
      'hover-color',
    ]) {
      const prop = '--sd-' + token
      copy.style.setProperty(prop, css.getPropertyValue(prop))
    }
    copy.style.position = 'fixed'
    copy.style.zIndex = '2147483646'
    copy.style.font = css.font
    copy.style.color = css.color
    copy.style.transformOrigin = 'top left'
    copy.style.transform =
      'scale(' + root.width / plane.offsetWidth + ',' + root.height / plane.offsetHeight + ')'
    plane.ownerDocument.body.append(copy)
  }
  place(x: number, y: number) {
    const r = this.plane.getBoundingClientRect()
    this.copy.style.left = px(r.left + ((x - this.dx) * r.width) / this.plane.offsetWidth)
    this.copy.style.top = px(r.top + ((y - this.dy) * r.height) / this.plane.offsetHeight)
  }
  remove() {
    delete this.plane.dataset.carry
    this.copy.remove()
  }
}
