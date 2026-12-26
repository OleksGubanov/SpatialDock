import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto(pathToFileURL('site/index.html').href)
  await page.locator('[data-name=Multi-area]').click()
  const plane = page.locator('.sd-plane:visible')
  await plane.evaluate((node) => {
    const samples = (window.samples = [])
    let start
    node.addEventListener(
      'pointermove',
      () => {
        start = performance.now()
      },
      { capture: true },
    )
    document.addEventListener('pointermove', (e) => {
      if (e.buttons !== 1) return
      const d = node.querySelector('[data-id=D]')
      samples.push({ ms: performance.now() - start, width: d.offsetWidth, x: e.clientX })
    })
  })
  const r = await plane.boundingBox()
  await plane.locator('[data-id=D] [data-corner=tl]').hover()
  await page.mouse.down()
  for (let i = 0; i < 10; i++) {
    for (const x of [0.1, 0.55]) await page.mouse.move(r.x + r.width * x, r.y + 55, { steps: 6 })
  }
  await page.keyboard.press('Escape')
  await page.mouse.up()
  const samples = await page.evaluate(() => window.samples)
  assert.equal(samples.length, 120)
  const widths = new Map()
  for (const s of samples) {
    if (widths.has(s.x)) assert.equal(widths.get(s.x), s.width)
    widths.set(s.x, s.width)
  }
  assert.equal(new Set(widths.values()).size, 2)
  assert.equal(await page.locator('#undo').isDisabled(), true)
  const times = samples.map((s) => s.ms).sort((a, b) => a - b)
  console.log(
    browser.version(),
    '120 pointermove events, p50/p95/p99/max ms',
    ...[59, 113, 118, 119].map((i) => times[i].toFixed(2)),
  )
} finally {
  await browser.close()
}
