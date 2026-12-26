import { build } from 'esbuild'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
// The prepared layouts exclude solver work from the timed interval.
// Test instrumentation uses private methods and must not be used by hosts.
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 960 } })
  const { outputFiles } = await build({
    entryPoints: ['tests/consumer.js'],
    bundle: true,
    globalName: 'host',
    outdir: 'out',
    write: false,
  })
  for (const file of outputFiles)
    await (file.path.endsWith('css')
      ? page.addStyleTag({ content: file.text })
      : page.addScriptTag({ content: file.text }))
  const rows = []
  for (const n of [4, 12, 32, 64]) {
    rows.push(
      await page.evaluate(async (n) => {
        document.body.style.cssText = 'width:1920px;height:960px;margin:0'
        const { core, renderer: r } = host.start(document.body, host.grid(n))
        const at = core.layout.areas[0].rect.right
        const layouts = Array.from(
          { length: 25 },
          (_, i) => core.preview({ type: 'resize', id: '0', side: 'right', at: at + 10 + i }).layout,
        )
        const samples = []
        for (let i = 0; i < 60; i++) {
          await new Promise(requestAnimationFrame)
          const start = performance.now()
          r.reflow(layouts[i % layouts.length])
          void r.root.offsetWidth
          if (i >= 10) samples.push(performance.now() - start)
        }
        samples.sort((a, b) => a - b)
        r.destroy()
        return { n, ms: [24, 47, 49, 49].map((i) => +samples[i].toFixed(3)) }
      }, n),
    )
  }
  console.log(
    JSON.stringify(
      { version: JSON.parse(readFileSync('package.json')).version, browser: browser.version(), rows },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
