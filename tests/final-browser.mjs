import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { checkFinalDemo } from './final-demo.mjs'
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const css = await Promise.all(
    ['base', 'light', 'dark'].map((n) => readFile('dist/themes/' + n + '.css', 'utf8')),
  )
  const bundle = await build({ entryPoints: ['tests/fixture.js'], bundle: true, write: false })
  const errors = []
  for (const deviceScaleFactor of [1, 1.25, 2]) {
    const p = await browser.newPage({ deviceScaleFactor, viewport: { width: 1350, height: 920 } })
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(4500)
    await p.setContent('<style>body{margin:0}' + css.join('\n') + '</style><body></body>')
    await p.addScriptTag({ content: bundle.outputFiles[0].text })
    const counts = await p.evaluate(() => {
      const counts = {}
      const check = (b, msg) => {
        if (!b) throw Error(msg)
      }
      const overlap = (r, s) =>
        Math.min(r.right, s.right) > Math.max(r.left, s.left) &&
        Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top)
      const editor = {
        id: 't0',
        name: 'Atlas',
        fullArea: true,
        create: ({ doc }) => doc.createElement('div'),
      }
      window.editor = editor
      function inspect() {
        const g = renderer.getContentGeometry('A')
        check(g.width === g.host.clientWidth && g.height === g.host.clientHeight, 'client')
        const bar = renderer.root.querySelector('[data-id=A] .sd-notch')
        const path = bar.querySelector('.sd-path path'),
          rect = bar.getBoundingClientRect()
        const tag = [
          bar.dataset.side,
          bar.dataset.density,
          rect.width,
          rect.height,
          g.width,
          g.height,
        ].join('/')
        check(
          g.controller.side === bar.dataset.side && g.controller.mode === bar.dataset.density,
          'actual ' + tag,
        )
        counts[g.controller.mode] = (counts[g.controller.mode] || 0) + 1
        if (g.collapsed) {
          check(
            !g.width &&
              !g.height &&
              !g.controllerRect &&
              !g.availableRegions.length &&
              !g.safeRect.right,
            'closed',
          )
        } else if (g.width && g.height) {
          const h = g.host.getBoundingClientRect(),
            r = g.controllerRect
          check(!!r, 'occupied ' + tag)
          if (!bar.hasAttribute('data-tile'))
            for (const k of ['left', 'top', 'right', 'bottom']) {
              const wide = k === 'left' || k === 'right'
              const value = rect[k] - (wide ? h.left : h.top)
              check(
                Math.abs(r[k] - Math.max(0, Math.min(wide ? g.width : g.height, value))) < 0.1,
                'local ' + tag + ' ' + k,
              )
            }
          const q = g.safeRect,
            i = g.safeInsets
          check(
            i.left === q.left &&
              i.top === q.top &&
              i.bottom === g.height - q.bottom &&
              i.right === g.width - q.right,
            'insets',
          )
          const regions = [q, ...g.availableRegions]
          for (const [i, q] of regions.entries()) {
            check(
              q.left >= 0 &&
                q.top >= 0 &&
                q.right <= g.width &&
                q.bottom <= g.height &&
                q.left <= q.right &&
                q.top <= q.bottom,
              'bounds',
            )
            check(
              !overlap(r, q) && regions.slice(i + 1).every((other) => !overlap(q, other)),
              'collision',
            )
          }
        }
        for (const button of bar.querySelectorAll('button')) {
          const q = button.getBoundingClientRect()
          check(
            document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)?.closest('button') ===
              button,
            'hit ' + tag,
          )
          for (const glyph of button.querySelectorAll('.sd-icon,.sd-title')) {
            const box = glyph.getBoundingClientRect()
            if (bar.dataset.density === 'unified')
              check(
                Math.abs(box.x + box.width / 2 - rect.x - rect.width / 2) < 0.1 &&
                  Math.abs(box.y + box.height / 2 - rect.y - rect.height / 2) < 0.1,
                'center',
              )
            if (bar.hasAttribute('data-tile')) continue
            for (const x of [box.left + 0.1, box.right - 0.1])
              for (const y of [box.top + 0.1, box.bottom - 0.1]) {
                const pt = new DOMPoint(x - rect.x, y - rect.y)
                check(
                  path.isPointInFill(pt) &&
                    (getComputedStyle(path).strokeWidth === '0px' || !path.isPointInStroke(pt)),
                  'contour ' +
                    path.isPointInFill(pt) +
                    ' stroke ' +
                    path.isPointInStroke(pt) +
                    ' ' +
                    getComputedStyle(path).strokeWidth +
                    ' ' +
                    tag +
                    ' ' +
                    pt.x +
                    ',' +
                    pt.y +
                    ' ' +
                    glyph.className +
                    ' ' +
                    path.getAttribute('d'),
                )
              }
          }
        }
      }
      window.inspect = inspect
      use({ layout: 'Grid', options: { contents: [editor] } })
      const g = renderer.getContentGeometry('A'),
        h = g.host.getBoundingClientRect()
      check(
        g.host.contains(
          document.elementFromPoint(h.left + g.safeRect.right - 1, h.top + g.safeRect.bottom - 1),
        ),
        'corner hit',
      )
      use({ width: 150, height: 90, options: { contents: [editor] } })
      for (const w of [
        150, 120, 110, 101, 93, 90, 85, 80, 76, 70, 65, 60, 55, 50, 60, 80, 95, 110, 150,
      ]) {
        renderer.root.parentElement.style.width = w + 'px'
        renderer.refresh()
        inspect()
        const bar = renderer.root.querySelector('.sd-notch')
        if (!bar.hasAttribute('data-tile'))
          check(!bar.querySelector('.sd-path path').getAttribute('d').endsWith('Z'), 'attached contour')
        if (w === 50 || w === 150) check(bar.dataset.side === (w === 50 ? 'left' : 'top'), 'rotation')
      }
      for (const side of ['top', 'bottom', 'left', 'right'])
        for (const align of ['start', 'center', 'end'])
          for (const [cornerStyle, iconSize, notchAngle, notchRadius, border] of [
            ['external', 15, 10, 10, 1],
            ['integrated', 9, 0, 0, 2],
            ['double-stroke', 26, 45, 18, 3],
          ]) {
            const horizontal = ['top', 'bottom'].includes(side)
            const pos = { side, align }
            editor.name = align === 'start' ? 'Atlas' : 'A long title for the adaptive controller'
            use({
              options: {
                contents: [editor],
                controllerPositions: { expanded: pos, collapsed: pos },
                appearance: { cornerStyle, sizes: { iconSize, notchAngle, notchRadius, border } },
              },
            })
            const resize = (long, short) => {
              const [w, h] = horizontal ? [long, short] : [short, long]
              Object.assign(renderer.root.parentNode.style, { width: w + 'px', height: h + 'px' })
              renderer.refresh()
              inspect()
            }
            for (const n of [
              800, 330, 205, 155, 120, 110, 108, 102, 85, 60, 44, 60, 100, 110, 155, 330, 800,
            ])
              resize(n, Math.min(n, 80))
            resize(800, 400)
            check(
              renderer.run({
                type: 'collapse',
                id: 'A',
                orientation: horizontal ? 'horizontal' : 'vertical',
              }).ok,
              'collapse',
            )
            for (const n of [800, 225, 150, 110, 84, 50, 37, 110, 800]) resize(n, 400)
            check(renderer.run({ type: 'restore', id: 'A' }).ok, 'restore')
            inspect()
          }
      return counts
    })
    assert.equal(Object.keys(counts).length, 4)
    console.log('H1 F42 live outlines and host rectangles', deviceScaleFactor, counts)
    if (deviceScaleFactor !== 1) {
      await p.close()
      continue
    }
    await p.evaluate(() => {
      use({ width: 1000, height: 800, options: { contents: [editor] } })
      const events = []
      renderer.root.addEventListener('sd:resize', (e) => events.push(e.detail))
      const fail = (msg) => {
        throw Error(msg)
      }
      const start = renderer.getContentGeometry('A')
      const state = core.serialize()
      renderer.refresh()
      if (events.length) fail('duplicate refresh')
      renderer.setControllerPositions({
        expanded: { side: 'top', align: 'center' },
        collapsed: { side: 'right', align: 'end' },
      })
      const g = events.at(-1)
      if (
        events.length !== 1 ||
        g.width !== start.width ||
        g.height !== start.height ||
        g.availableRegions.length !== 2 ||
        g.controller.collapsedPosition.side !== 'right'
      )
        fail('constant size')
      g.controller.expandedPosition.side = 'left'
      if (renderer.getContentGeometry('A').controller.expandedPosition.side !== 'top')
        fail('isolated snapshot')
      editor.name = 'A'
      renderer.refresh()
      if (events.length !== 2) fail('title')
      renderer.setAppearance({ sizes: { notchAngle: 25 } })
      if (events.length !== 3) fail('shape')
      renderer.refresh()
      if (events.length !== 3 || core.serialize() !== state || core.canUndo) fail('loop or history')
      const s = core.layout
      s.areas[0].positions = { expanded: { side: 'bottom', align: 'end' } }
      if (!core.load(JSON.stringify(s)).ok || events.at(-1).controller.side !== 'bottom') fail('load')
      const child = core.layout
      delete s.areas[0].positions
      s.areas[0].content = null
      s.areas[0].child = child
      if (!core.load(JSON.stringify(s)).ok) fail('nest')
      const nested = events.findLast(
        (e) =>
          e.host.firstElementChild?.tagName === 'DIV' &&
          e.controller?.side === 'bottom' &&
          e.host !== start.host,
      )
      if (!nested || !nested.controllerRect || nested.width >= start.width) fail('nested host')
      window.nestedGeometry = { nested, events }
      renderer.root.parentElement.style.width = '740px'
    })
    await p.waitForFunction(() =>
      nestedGeometry.events.some(
        (e) => e.host === nestedGeometry.nested.host && e.width > 0 && e.width < 740,
      ),
    )
    for (const algorithm of ['proportional', 'sequential']) {
      await p.evaluate((algorithm) => {
        use({ layout: 'Columns', width: 1200, height: 840, options: { contents: [editor], algorithm } })
        renderer.setCollapseSnapThreshold(20)
        window.events = []
        renderer.root.addEventListener('sd:resize', (e) => {
          if (e.detail.id === 'A') events.push(e.detail)
        })
      }, algorithm)
      const edge = p.locator('[data-id=A] [data-edge=right]')
      const rect = await edge.boundingBox()
      for (const cancel of [true, false]) {
        await edge.hover()
        await p.mouse.down()
        for (const w of [180, 110, 104, 99, 86, 58, 57, 56, 53, 56, 57, 85, 56]) {
          await p.mouse.move(rect.x + rect.width / 2 + w - 600, 400)
          await p.evaluate(() => new Promise(requestAnimationFrame))
          const result = await p.evaluate(() => {
            inspect()
            const g = events.at(-1)
            return [g.preview, g.collapsed, document.querySelector('[data-id=A]').offsetWidth]
          })
          assert.deepEqual(result, [true, w <= 56, w <= 56 ? 36 : w])
        }
        if (cancel) await p.keyboard.press('Escape')
        await p.mouse.up()
        assert.deepEqual(
          await p.evaluate(() => [events.at(-1).preview, events.at(-1).collapsed, core.canUndo]),
          [false, !cancel, !cancel],
        )
      }
      for (const type of ['undo', 'redo', 'undo'])
        assert.ok(
          await p.evaluate(
            (type) => renderer.run({ type }).ok && events.at(-1).collapsed === (type === 'redo'),
            type,
          ),
        )
    }
    // The destination is temporarily absent in the join preview. Its
    // editor has no usable surface until cancellation or undo.
    await p.evaluate(() => {
      use({ layout: 'Columns', width: 1200, height: 800, options: { contents: [editor] } })
      const s = core.layout
      s.areas[1].content = 't0'
      if (!core.load(JSON.stringify(s)).ok) throw Error('load pair')
      window.original = renderer.getContentGeometry('B').host.firstElementChild
    })
    for (const cancel of [true, false]) {
      await p.locator('[data-id=A] [data-corner=tr]').hover()
      await p.mouse.down()
      await p.mouse.move(900, 400, { steps: 6 })
      await p.locator('.sd-hint[data-closing=B]').waitFor()
      assert.ok(
        await p.evaluate(() => {
          const b = renderer.getContentGeometry('B')
          const a = renderer.getContentGeometry('A')
          return (
            b.preview &&
            !b.safeRect.right &&
            !b.controllerRect &&
            !b.availableRegions.length &&
            a.preview &&
            a.width > 1100
          )
        }),
      )
      if (cancel) await p.keyboard.press('Escape')
      await p.mouse.up()
      if (!cancel)
        await p.evaluate(() => {
          if (renderer.getContentGeometry('B') !== null || !renderer.run({ type: 'undo' }).ok)
            throw Error('removed')
        })
      assert.ok(
        await p.evaluate(() => {
          const g = renderer.getContentGeometry('B')
          return !g.preview && g.safeRect.right > 0 && g.host.firstElementChild === original
        }),
      )
    }
    await p.evaluate(() => {
      use({
        layout: 'Columns',
        width: 1200,
        height: 840,
        options: { collapseSnapThreshold: 20, canCommand: (action) => action !== 'collapse' },
      })
      const g = renderer.getContentGeometry('A')
      if (g.controllerRect || g.safeRect.bottom !== g.height || g.availableRegions.length)
        throw Error('legacy host')
      if (core.preview({ type: 'resize', side: 'right', id: 'A', at: 56 }).ok) throw Error('policy')
    })
    console.log(
      'F41 and F42 real drag, policy, nested, initial, same-size, reload, preview/cancel, undo/redo',
    )
    await p.goto(pathToFileURL('site/index.html').href)
    await checkFinalDemo(p)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
