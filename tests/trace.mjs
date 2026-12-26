// Separate diagnostic series. Chromium tracing imposes additional overhead.
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
const { outputFiles } = await build({
  entryPoints: ['tests/consumer.js'],
  bundle: true,
  globalName: 'host',
  outdir: 'out',
  write: false,
})
const report = {
  version: JSON.parse(readFileSync('package.json')).version,
  chromium: browser.version(),
  rows: [],
}
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 960 } })
  for (const file of outputFiles)
    await (file.path.endsWith('.css')
      ? page.addStyleTag({ content: file.text })
      : page.addScriptTag({ content: file.text }))
  const cdp = await page.context().newCDPSession(page)
  for (const n of [4, 12, 32, 64]) {
    const events = []
    const collect = ({ value }) => events.push(...value)
    cdp.on('Tracing.dataCollected', collect)
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,blink.user_timing',
      transferMode: 'ReportEvents',
    })
    const samples = await page.evaluate(async (n) => {
      document.body.style.cssText = 'width:1920px;height:960px;margin:0'
      const Native = window.ResizeObserver
      let editor = 0
      window.ResizeObserver = class extends Native {
        constructor(f) {
          super((entries, observer) => {
            if (entries[0].target.tagName !== 'CANVAS') return f(entries, observer)
            const t = performance.now()
            f(entries, observer)
            editor += performance.now() - t
          })
        }
      }
      const { core, renderer } = host.start(document.body, host.grid(n, true))
      const frame = () => new Promise(requestAnimationFrame)
      const at = core.layout.areas[0].rect.right
      await frame()
      await frame()
      const samples = []
      for (let i = -5; i < 30; i++) {
        if (i >= 0) performance.mark('sd-frame-' + i)
        editor = 0
        const t = performance.now()
        const p = core.preview({ type: 'resize', id: '0', side: 'right', at: at + 10 + ((i + 5) % 24) })
        const t1 = performance.now()
        renderer.reflow(p.layout)
        void renderer.root.offsetWidth
        const t2 = performance.now()
        await frame()
        if (i >= 0) samples.push({ core: t1 - t, renderWithLayout: t2 - t1, editor })
      }
      performance.mark('sd-frame-30')
      renderer.destroy()
      window.ResizeObserver = Native
      return samples
    }, n)
    const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    await done
    cdp.off('Tracing.dataCollected', collect)
    const marks = events.filter((e) => e.name.startsWith('sd-frame-')).sort((a, b) => a.ts - b.ts)
    if (marks.length !== 31) throw Error('missing trace markers ' + marks.length)
    const timeline = events.filter((e) => e.tid === marks[0].tid && e.ph === 'X')
    for (const [i, row] of samples.entries()) {
      const from = marks[i].ts,
        to = marks[i + 1].ts
      for (const name of ['Layout', 'UpdateLayoutTree', 'Paint', 'PrePaint']) {
        // Union nested trace ranges so paint descendants are not counted twice.
        let until = from,
          total = 0
        for (const event of timeline
          .filter((e) => e.name === name && e.ts < to && e.ts + e.dur > from)
          .sort((a, b) => a.ts - b.ts)) {
          const end = Math.min(to, event.ts + event.dur)
          total += Math.max(0, end - Math.max(until, event.ts))
          until = Math.max(until, end)
        }
        row[name] = total / 1000
      }
      row.frame = (to - from) / 1000
    }
    const data = { n }
    for (const k of Object.keys(samples[0])) {
      const values = samples.map((s) => s[k]).sort((a, b) => a - b)
      data[k] = [14, 28, 29, 29].map((i) => +values[i].toFixed(3))
    }
    report.rows.push(data)
  }
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
