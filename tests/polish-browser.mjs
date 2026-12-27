import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
const errors = []
try {
  const p = await browser.newPage({ viewport: { width: 1320, height: 870 } })
  p.setDefaultTimeout(5000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL('site/index.html').href)
  await p.evaluate(() => {
    localStorage.setItem(
      'spatialdock.1.preferences',
      JSON.stringify({
        controllerStyle: { display: 'text' },
        appearance: { sizes: { notchRadius: 6, notchDepth: 36 } },
        controllerPositions: {
          expanded: { side: 'top', align: 'end' },
          collapsed: { side: 'bottom', align: 'center' },
        },
      }),
    )
  })
  await p.reload()
  await p.locator('#settings').click()
  const pref = (name) => p.locator('#preferences [name=' + name + ']')
  for (const [name, options] of [
    ['order', ['forward', 'reverse']],
    ['display', ['both', 'icon']],
  ]) {
    assert.deepEqual(
      await pref(name)
        .locator('option')
        .evaluateAll((a) => a.map((o) => o.value)),
      options,
    )
    assert.equal(await pref(name).inputValue(), options[0])
  }
  await p.locator('#controller summary').click()
  assert.equal(await pref('notchRadius').inputValue(), '6')
  assert.equal(await pref('notchAngle').inputValue(), '10')
  await pref('notchAngle').fill('24')
  await pref('order').selectOption('reverse')
  await p.locator('#bar [data-action=resetControl]').click()
  assert.equal(await p.locator('#fold [aria-checked=true][data-side=bottom]').count(), 1)
  await p.locator('#fold summary').click()
  await pref('locale').selectOption('en')
  assert.equal(await pref('strip').isVisible(), false)
  assert.equal(await pref('notchAngle').isVisible(), true)
  await p.reload()
  await p.locator('#settings').click()
  await p.locator('#controller summary').click()
  assert.equal(await pref('notchAngle').inputValue(), '24')
  assert.equal(await pref('order').inputValue(), 'reverse')
  await p.locator('#demo-help summary').click()
  assert.match(await p.locator('#demo-stats').innerText(), /Docks 1/)
  await p.locator('#controller .reset-section').click()
  assert.equal(await pref('notchAngle').inputValue(), '10')
  console.log('26.8.1 settings, old preferences, two independent resets, RU/EN')
  const bundle = await build({ entryPoints: ['tests/fixture.js'], bundle: true, write: false })
  const css = await Promise.all(
    ['base', 'dark', 'light'].map((n) => readFile('dist/themes/' + n + '.css', 'utf8')),
  )
  const setup = async (page) => {
    await page.goto('about:blank')
    await page.setContent('<style>body{margin:0}' + css.join('') + '</style><body></body>')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
  }
  // Start pointer tests after the new root's initial ResizeObserver pass.
  const settled = (page) =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
  await setup(p)
  const dom = () =>
    p
      .locator('.sd-area')
      .evaluateAll((ns) =>
        ns.map((n) => [n.dataset.id, n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight]),
      )
  const state = () => p.evaluate(() => core.serialize())
  const restore = async () => {
    await p.keyboard.press('Escape')
    await p.mouse.up()
  }
  await p.evaluate(() => {
    use({
      layout: 'Grid',
      width: 1200,
      height: 800,
      options: {
        snapThreshold: 0,
        appearance: { sizes: { strip: 42, interactiveMinimum: 38, radius: 16 } },
      },
    })
    const s = core.layout
    ;[
      [0, 0, 600, 800],
      [600, 0, 900, 42],
      [900, 0, 1200, 42],
      [600, 42, 1200, 800],
    ].forEach(([left, top, right, bottom], i) => (s.areas[i].rect = { left, top, right, bottom }))
    for (let a of s.areas.slice(1, 3)) a.collapsed = { side: 'top', edge: 'bottom', ratio: 0.5 }
    if (!core.load(JSON.stringify(s)).ok) throw Error('strip fixture')
  })
  await settled(p)
  const before = await dom()
  const saved = await state()
  for (const cancel of [true, false]) {
    await p.mouse.move(904, 21)
    await p.mouse.down()
    for (const d of [85, 172, 202, 240, 258, 278, 380, 172, 240]) {
      await p.mouse.move(904 - d, 21)
      await p.evaluate(() => new Promise(requestAnimationFrame))
      assert.equal((await dom())[0][3], 600 - Math.round((d * 558) / 816))
    }
    const final = await dom()
    await p.keyboard.down('Shift')
    assert.equal((await dom())[0][3], 600)
    await p.keyboard.up('Shift')
    assert.deepEqual(await dom(), final)
    assert.equal(await state(), saved)
    if (cancel) await restore()
    else {
      await p.mouse.up()
      assert.deepEqual(await dom(), final)
      await p.evaluate(() => core.execute({ type: 'undo' }))
    }
    assert.deepEqual(await dom(), before)
    assert.equal(await state(), saved)
  }
  console.log('26.8.1 recorded strip drag, Shift, return path, cancel and commit')
  for (const layout of ['Grid', 'Chain', 'Columns', 'T-junction', 'Non-slicing']) {
    for (const algorithm of ['proportional', 'sequential']) {
      await p.evaluate(
        ([layout, algorithm]) => use({ layout, width: 1200, height: 800, options: { algorithm } }),
        [layout, algorithm],
      )
      await settled(p)
      const origin = await dom(),
        untouched = await state()
      const grip = p.locator('[data-id=A] [data-action=grip]')
      const [x, y] = await p.evaluate(() => {
        const rect = core.previewExtraction('A').layout.areas.find((a) => a.id === 'B').rect
        return [Math.round(0.8 * rect.left + 0.2 * rect.right), Math.round((rect.top + rect.bottom) / 2)]
      })
      for (const cancel of [true, false]) {
        await grip.hover()
        await p.mouse.down()
        await p.mouse.move(x, y, { steps: cancel ? 8 : 1 })
        const initial = await dom()
        assert.equal(await p.locator('[data-flight=inserted]').count(), 1, layout)
        await p.mouse.move(20, 790)
        await p.mouse.move(x, y, { steps: cancel ? 1 : 8 })
        assert.deepEqual(await dom(), initial)
        assert.equal(await state(), untouched)
        if (cancel) await restore()
        else {
          await p.mouse.up()
          assert.deepEqual(await dom(), initial)
          await p.evaluate(() => core.execute({ type: 'undo' }))
        }
        assert.deepEqual(await dom(), origin)
        assert.equal(await state(), untouched)
      }
    }
  }
  console.log('26.8.1 grip replay and commit on five layouts × both algorithms')
  for (const factor of [1, 1.25, 2]) {
    const q =
      factor === 1
        ? p
        : await browser.newPage({ deviceScaleFactor: factor, viewport: { width: 1100, height: 760 } })
    if (q !== p) {
      q.setDefaultTimeout(5000)
      q.on('pageerror', (e) => errors.push(e.message))
      await setup(q)
    }
    for (const theme of ['light', 'dark'])
      for (const cornerStyle of ['external', 'integrated', 'double-stroke']) {
        await q.evaluate(
          ({ theme, cornerStyle }) =>
            use({
              width: 42,
              height: 42,
              options: {
                theme,
                appearance: { cornerStyle, sizes: { radius: 18, iconSize: 19, border: 3 } },
              },
            }),
          { theme, cornerStyle },
        )
        await settled(q)
        const icon = q.locator('[data-unified] .sd-icon')
        const check = async () =>
          assert.ok(
            await icon.evaluate((n) => {
              const f = n.closest('.sd-frame')
              const a = f.getBoundingClientRect(),
                b = n.getBoundingClientRect()
              return (
                Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 0.51 &&
                Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 0.51 &&
                getComputedStyle(f.querySelector('.sd-path')).display === 'none' &&
                getComputedStyle(n.parentNode).backgroundColor === 'rgba(0, 0, 0, 0)'
              )
            }),
          )
        await check()
        await icon.hover()
        await check()
        await q.keyboard.press('Tab')
        await q.locator('[data-unified]').focus()
        await check()
        await q.mouse.down()
        await check()
        await q.mouse.up()
        await q.keyboard.press('Escape')
      }
    for (const side of ['top', 'right', 'bottom', 'left'])
      for (const angle of [0, 24]) {
        await q.evaluate(
          ({ side, angle }) => {
            use({
              width: 1000,
              height: 720,
              layout: 'Columns',
              options: {
                theme: angle ? 'dark' : 'light',
                appearance: { sizes: { notchAngle: angle, notchRadius: 7, notchDepth: 40, border: 2 } },
              },
            })
            const s = core.layout
            Object.assign(s.areas[0].control, { side, order: 'reverse' })
            if (!core.load(JSON.stringify(s)).ok) throw Error('legacy control')
          },
          { side, angle },
        )
        await settled(q)
        const bar = q.locator('[data-id=A] .sd-notch')
        assert.equal(await bar.locator('button').first().getAttribute('data-action'), 'grip')
        const embedded = await bar.locator('.sd-path path').getAttribute('d')
        assert.ok(!embedded.endsWith('Z'))
        await bar.locator('[data-action=grip]').hover()
        await q.mouse.down()
        await q.mouse.move(740, 450)
        const flight = q.locator('.sd-flight .sd-path path')
        const path = await flight.getAttribute('d')
        assert.ok(path.endsWith('Z') && path !== embedded + ' Z')
        const arcs = [...path.matchAll(/A7 7 0 0 ([01])/g)].map((m) => m[1])
        assert.equal(arcs.length, 4)
        assert.equal(new Set(arcs).size, 1)
        const tilt = await flight.evaluate((path, side) => {
          const segments = path.getAttribute('d').split(/[AMLZ]/)
          const [a, b] = [segments[2], segments[3]].map((s) => s.trim().split(' ').slice(-2).map(Number))
          let [dx, dy] = a.map((x, i) => Math.abs(x - b[i]))
          if (['right', 'left'].includes(side)) [dx, dy] = [dy, dx]
          return (Math.atan2(dx, dy) * 180) / Math.PI
        }, side)
        assert.ok(Math.abs(tilt - angle) < 0.01)
        await q.keyboard.press('Escape')
        await q.mouse.up()
      }
    if (q !== p) await q.close()
  }
  assert.deepEqual(errors, [])
  console.log('26.8.1 attached/flight geometry, legacy order, Unified at 100/125/200%')
} finally {
  await browser.close()
}
