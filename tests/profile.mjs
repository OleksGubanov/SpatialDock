import { build } from 'esbuild'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { cpus, totalmem, availableParallelism } from 'node:os'
import { DockCore } from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'
import { grid } from './profile-grid.mjs'
const percentile = (values) => {
  const sorted = values.slice().sort((a, b) => a - b)
  return [0.5, 0.95, 0.99, 1].map((p) => +sorted[Math.ceil(sorted.length * p) - 1].toFixed(3))
}
const report = {
  version: JSON.parse(readFileSync('package.json')).version,
  cpu: cpus()[0].model,
  cpus: availableParallelism(),
  ram: totalmem(),
  node: process.version,
  core: {},
  browser: [],
}
for (const [name, layout, cmd] of [
  ...[4, 12, 32, 64].map((n) => [
    n,
    grid(n),
    { type: 'resize', side: 'right', id: '0', at: 1920 / (n === 4 ? 2 : n === 12 ? 4 : 8) + 20 },
  ]),
  ...['T-junction', 'Non-slicing', 'Reflow', 'Blocked'].map((name) => [
    name,
    preset(name),
    { type: 'expand', side: 'right', id: 'A', at: 1200 },
  ]),
]) {
  const c = new DockCore(layout),
    values = []
  let ok
  for (let i = -100; i < 1000; i++) {
    const t = performance.now()
    ok = c.preview(cmd).ok
    if (i >= 0) values.push(performance.now() - t)
  }
  report.core[name] = { ok, ms: percentile(values) }
}
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
report.chromium = browser.version()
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
  for (const n of [4, 12, 32, 64, 'nested'])
    for (const rich of [false, true]) {
      const result = await page.evaluate(
        async ({ n, rich }) => {
          document.body.style.cssText = 'margin:0;height:960px;width:1920px'
          const layout = host.grid(n === 'nested' ? 4 : n, rich)
          if (n === 'nested') layout.areas[2].child = host.grid(4, rich)
          const { renderer: r, core: c, stats } = host.start(document.body, layout)
          let previews = 0,
            renders = 0,
            draws = 0
          for (const [obj, key] of [
            [c, 'preview'],
            [r, 'reflow'],
            [r, 'render'],
            [r, 'draw'],
          ]) {
            const fn = obj[key].bind(obj)
            obj[key] = (...args) => {
              if (key === 'preview') previews++
              else if (key === 'draw') draws++
              else renders++
              return fn(...args)
            }
          }
          const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
          await frame()
          await frame()
          const series = []
          const long = []
          const obs = new PerformanceObserver((list) => long.push(...list.getEntries()))
          obs.observe({ type: 'longtask' })
          for (const type of ['resize', 'theme']) {
            const ms = [],
              intervals = []
            let previous = await frame(),
              begin
            for (let i = -5; i < 40; i++) {
              if (!i) {
                begin = performance.now()
                previews = renders = draws = 0
              }
              const t = performance.now()
              if (type === 'theme') r.setTheme(i % 2 ? 'light' : 'dark')
              else {
                const next = c.preview({
                  type: 'resize',
                  id: '0',
                  side: 'right',
                  at: layout.areas[0].rect.right + 10 + ((i + 5) % 24),
                })
                if (!next.ok) throw Error(next.reason)
                r.reflow(next.layout)
              }
              void r.root.offsetWidth
              const elapsed = performance.now() - t
              const stamp = await frame()
              if (i >= 0) {
                ms.push(elapsed)
                intervals.push(stamp - previous)
              }
              previous = stamp
            }
            const end = performance.now()
            await frame()
            await frame()
            series.push({
              type,
              ms,
              intervals,
              previews,
              renders,
              draws,
              long: long.filter((e) => e.startTime >= begin && e.startTime < end).length,
              missed: intervals.reduce((s, v) => s + Math.max(0, Math.round(v / (1000 / 60)) - 1), 0),
            })
          }
          obs.disconnect()
          r.destroy()
          return { n, rich, series, stats }
        },
        { n, rich },
      )
      for (const row of result.series) {
        row.ms = percentile(row.ms)
        row.intervals = percentile(row.intervals)
      }
      report.browser.push(result)
      console.error(n, rich)
    }
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
