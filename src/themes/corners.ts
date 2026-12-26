// R is the OUTER radius. The stroke extends inwards. The diagonal is
// tangent to a circle of radius R+clearance, centred at (R,R).
export function externalPath(R: number, clearance: number, rounding: number) {
  const length = (2 - Math.SQRT2) * R - Math.SQRT2 * clearance
  if (length < 1) return ''
  const k = Math.min(rounding, length / (2 + Math.SQRT2))
  if (!k) return 'M0 0H' + length + 'L0 ' + length + 'Z'
  const d = k * (1 + Math.SQRT2),
    t = d / Math.SQRT2
  const arc = 'A' + k + ' ' + k + ' 0 0 1 '
  return (
    'M' +
    k +
    ' 0H' +
    (length - d) +
    arc +
    (length - t) +
    ' ' +
    t +
    'L' +
    t +
    ' ' +
    (length - t) +
    arc +
    '0 ' +
    (length - d) +
    'V' +
    k +
    arc +
    k +
    ' 0Z'
  )
}
