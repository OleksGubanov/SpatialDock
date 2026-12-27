import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  p.setDefaultTimeout(3500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL('site/index.html').href)
  const dock = (id) => p.locator('section:visible > .sd-root > .sd-plane > [data-id=' + id + ']')
  const width = async (n) => (await n.boundingBox()).width
  await p.locator('[data-name=Grid]').click()
  await p.locator('#settings').click()
  await p.locator('#controller-positions summary').click()
  const groups = p.locator('#controller-positions [role=radiogroup]')
  assert.equal(await groups.count(), 2)
  for (const [i, g] of (await groups.all()).entries()) {
    const dots = g.getByRole('radio')
    assert.equal(await dots.count(), 12)
    for (const b of await dots.all()) {
      await b.click()
      assert.equal(await b.getAttribute('aria-checked'), 'true')
      assert.equal(await g.locator('[aria-checked=true]').count(), 1)
    }
    await dots.nth(i ? 4 : 1).click()
  }
  await p.screenshot({ path: 'artifacts/positions67.png' })
  await p.reload()
  await p.locator('#settings').click()
  await p.locator('#controller-positions summary').click()
  assert.equal(await groups.nth(1).getByRole('radio').nth(4).getAttribute('aria-checked'), 'true')
  await p.locator('#dismiss').click()
  await dock('B').locator('[data-action=menu]').click()
  assert.deepEqual(
    (await p.getByRole('menuitem').evaluateAll((nodes) => nodes.map((n) => n.dataset.action))).slice(
      0,
      4,
    ),
    ['vertical', 'horizontal', 'collapseVertical', 'collapse'],
  )
  await p.locator('.sd-popup [data-action=collapseVertical]').click()
  assert.equal(await width(dock('B')), 36)
  assert.equal(await dock('B').locator('.sd-notch').getAttribute('data-side'), 'right')
  await dock('B').locator('[data-action=menu]').click()
  await p.locator('.sd-popup [data-action=collapse]').click()
  assert.equal(await dock('B').getAttribute('data-collapsed'), 'false')
  console.log('F22 F24 F25 both grids, 24 choices, reload and command order')

  const bundle = await build({ entryPoints: ['tests/fixture.js'], bundle: true, write: false })
  const css = await Promise.all(
    ['base', 'light', 'dark'].map((n) => readFile('dist/themes/' + n + '.css', 'utf8')),
  )
  await p.goto('about:blank')
  await p.setContent('<style>body{margin:0}' + css.join('\n') + '</style><body></body>')
  await p.addScriptTag({ content: bundle.outputFiles[0].text })
  const use = async (layout = 'Grid', options = {}, nested = false) => {
    await p.evaluate(
      (args) => {
        use(args)
        window.log = []
        for (const event of ['resizestart', 'resize', 'resizeend', 'resizecancel']) {
          renderer.root.addEventListener('sd:' + event, (e) => {
            if (e.target === renderer.root) log.push([event, e.detail.id, e.detail.preview])
          })
        }
        renderer.root.addEventListener('pointerdown', (e) => (window.pid = e.pointerId))
      },
      { width: 1080, height: 680, layout, options, nested },
    )
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  const execute = async (cmd) => {
    const r = await p.evaluate((cmd) => core.execute(cmd), cmd)
    assert.ok(r.ok, r.reason)
    return r.layout
  }
  const area = (id) => p.locator('body > div > .sd-root > .sd-plane > [data-id=' + id + ']')
  const state = () => p.evaluate(() => core.serialize())
  await use('Single')
  const checked = await p.evaluate(() => {
    const sides = ['left', 'right', 'top', 'bottom']
    let count = 0
    for (const side of sides)
      for (const align of ['start', 'center', 'end']) {
        const position = { side, align }
        renderer.setControllerPositions({ expanded: position, collapsed: position })
        for (const folded of [false, true]) {
          if (
            folded &&
            !renderer.run({
              type: 'collapse',
              id: 'A',
              orientation: ['top', 'bottom'].includes(side) ? 'horizontal' : 'vertical',
            }).ok
          )
            throw Error('collapse')
          const bar = renderer.root.querySelector('[data-id=A] .sd-notch')
          const vertical = ['left', 'right'].includes(side)
          const frame = bar.closest('.sd-frame').getBoundingClientRect()
          const r = bar.getBoundingClientRect()
          const delta = vertical
            ? r.top + r.bottom - frame.top - frame.bottom
            : r.left + r.right - frame.left - frame.right
          if (
            bar.dataset.side !== side ||
            (align === 'center' ? Math.abs(delta) > 1 : align === 'start' ? delta >= 0 : delta <= 0)
          )
            throw Error(JSON.stringify([position, folded, delta]))
          if (folded) core.execute({ type: 'undo' })
          count++
        }
      }
    return count
  })
  assert.equal(checked, 24)
  await use('Grid', { controllerPositions: { expanded: { side: 'right', align: 'start' } } })
  const first = area('A')
  await first.locator('[data-action=menu]').click()
  await p.locator('.sd-positions summary').click()
  await p.locator('.sd-positions [role=radiogroup]').first().locator('button').first().click()
  assert.equal(await first.locator('.sd-notch').getAttribute('data-side'), 'top')
  await p.locator('.sd-positions .sd-item').first().click()
  assert.equal(await first.locator('.sd-notch').getAttribute('data-side'), 'right')
  await p.keyboard.press('Escape')
  console.log('F22 F25 all physical positions and individual override/reset')
  const a = area('A'),
    bar = a.locator('.sd-notch')
  const size = async (w, h) => {
    await p.evaluate(
      ([w, h]) => {
        Object.assign(renderer.root.parentElement.style, { width: w + 'px', height: h + 'px' })
        renderer.refresh()
      },
      [w, h],
    )
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  for (const theme of ['dark', 'light'])
    for (const cornerStyle of ['external', 'integrated', 'double-stroke']) {
      await use('Single', { theme, appearance: { cornerStyle } })
      const before = await state()
      for (const [n, density] of [
        [360, 'full'],
        [155, 'compact'],
        [110, 'minimal'],
        [37, 'unified'],
        [24, 'unified'],
        [110, 'minimal'],
        [155, 'compact'],
        [360, 'full'],
      ]) {
        await size(n, n)
        assert.equal(await bar.getAttribute('data-density'), density, n + ' ' + cornerStyle)
        assert.ok(
          await bar.evaluate((b) => {
            const r = b.closest('.sd-frame').getBoundingClientRect()
            const buttons = [...b.querySelectorAll('button')]
            return buttons.every((e) => {
              const q = e.getBoundingClientRect()
              return (
                q.left >= r.left &&
                q.right <= r.right &&
                q.top >= r.top &&
                q.bottom <= r.bottom &&
                document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)?.closest('button') === e
              )
            })
          }),
        )
      }
      await size(50, 360)
      assert.equal(await bar.getAttribute('data-side'), 'left')
      await size(500, 360)
      assert.equal(await bar.getAttribute('data-side'), 'top')
      assert.equal(await state(), before)
    }
  console.log('F21 F23 F29 density transitions, orientation and real hit tests')
  await use('Grid')
  await execute({ type: 'resize', id: 'A', side: 'right', at: 55, scope: 'segment' })
  await execute({ type: 'resize', id: 'A', side: 'bottom', at: 54, scope: 'segment' })
  const menu = a.locator('[data-unified]')
  assert.equal(await menu.count(), 1)
  await menu.click()
  await p.locator('.sd-popup [data-action=selector]').click()
  await p.locator('.sd-popup [data-content=t1]').first().waitFor()
  await p.keyboard.press('Escape')
  await menu.focus()
  await p.keyboard.press('Enter')
  await p.locator('.sd-popup [data-action=collapseVertical]').click()
  assert.equal(await menu.count(), 1)
  const old = await state()
  for (const cancel of [true, false]) {
    await menu.hover()
    await p.mouse.down()
    await p.mouse.move(900, 620, { steps: 6 })
    assert.equal(await p.locator('.sd-flight').count(), 1)
    if (cancel) await p.keyboard.press('Escape')
    await p.mouse.up()
    assert.equal(await p.locator('.sd-popup').count(), 0)
    if (cancel) assert.equal(await state(), old)
  }
  assert.notEqual(await state(), old)
  assert.equal(await a.getAttribute('data-collapsed'), 'true')
  const grip = a.locator('[data-action=grip]')
  assert.ok(await grip.isEnabled())
  await grip.hover()
  await p.mouse.down()
  await p.mouse.move(125, 129, { steps: 5 })
  await p.mouse.up()
  assert.equal(await a.getAttribute('data-collapsed'), 'true')
  await execute({ type: 'restore', id: 'A' })
  assert.equal(await a.locator('textarea').count(), 1)
  assert.deepEqual(errors, [])
  console.log('F20 F28 unified click, picker, keyboard, cancel, folded drop, grip and restore')
} finally {
  await browser.close()
}
