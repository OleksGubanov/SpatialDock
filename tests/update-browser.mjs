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
  await p.locator('#dock-settings summary').click()
  const field = (name) => p.locator('#dock-settings [name=' + name + ']')
  await field('lock').selectOption('height')
  await field('minWidth').fill('310')
  await field('minWidth').press('Tab')
  await field('close').uncheck()
  await field('split').uncheck()
  await field('move').uncheck()
  await field('collapse').uncheck()
  await field('resize').uncheck()
  assert.equal(await field('lock').inputValue(), 'height')
  assert.equal(await field('minWidth').inputValue(), '310')
  assert.equal(await p.locator('.sd-error').count(), 0)
  await p.screenshot({ path: 'artifacts/controls66.png' })
  await p.locator('#dismiss').click()
  const a = dock('A')
  assert.equal(await a.locator('.sd-corner,.sd-edge').count(), 0)
  assert.ok(await a.locator('[data-action=grip]').isDisabled())
  await a.locator('[data-action=menu]').click()
  for (const k of ['vertical', 'horizontal', 'collapse', 'close', 'detach'])
    assert.ok(await p.locator('.sd-popup [data-action=' + k + ']').isDisabled(), k)
  await p.keyboard.press('Escape')
  await p.locator('#settings').click()
  await field('clear').click()
  await field('nest').click()
  await p.locator('#dismiss').click()
  assert.equal(await a.locator('.sd-nest .sd-area').count(), 4)
  await p.locator('#undo').click()
  assert.equal(await a.locator('.sd-nest').count(), 0)
  await p.locator('#redo').click()
  assert.equal(await a.locator('.sd-nest .sd-area').count(), 4)
  console.log('F06–08 F13 F15 F16 demo rules, menus, nested undo and redo')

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
  const edge = (id = 'A', side = 'right') => area(id).locator(':scope > [data-edge=' + side + ']')
  const state = () => p.evaluate(() => core.serialize())
  const drag = async (loc, dx, dy = 0) => {
    const r = await loc.boundingBox(),
      x = r.x + r.width / 2,
      y = r.y + r.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 5 })
    return { x, y }
  }
  for (const key of ['Alt', 'Control']) {
    await use('Grid', { segmentModifier: key, snapThreshold: 8 })
    const before = await state()
    await p.keyboard.down(key)
    await p.keyboard.down('Shift')
    await drag(edge(), 100)
    assert.equal(await width(area('A')), 640)
    assert.equal(await width(area('C')), 540)
    assert.equal(await p.locator('.sd-hint').getAttribute('data-algorithm'), 'sequential')
    await p.keyboard.up(key)
    assert.equal(await width(area('C')), 640)
    await p.keyboard.down(key)
    assert.equal(await width(area('C')), 540)
    await p.mouse.up()
    await p.keyboard.up('Shift')
    await drag(edge(), -94)
    await p.mouse.up()
    await p.keyboard.up(key)
    assert.equal(await width(area('A')), 540)
    await execute({ type: 'undo' })
    assert.equal(await width(area('A')), 640)
    await execute({ type: 'undo' })
    assert.equal(await state(), before)
    assert.equal(await p.evaluate(() => core.canUndo), false)
  }
  console.log('F01 F05 F10 F15 F17 real segment, modifier changes and snap')
  for (const theme of ['dark', 'light'])
    for (const cornerStyle of ['external', 'integrated', 'double-stroke']) {
      await use('Single', { theme, appearance: { cornerStyle, sizes: { radius: 20 } } })
      for (const side of ['left', 'right', 'top', 'bottom']) {
        await execute({ type: 'control', id: 'A', patch: { side } })
        await execute({ type: 'collapse', id: 'A' })
        assert.equal(await area('A').locator('.sd-corner').count(), 0)
        assert.equal(
          await area('A')
            .locator('.sd-frame')
            .evaluate((n) => getComputedStyle(n).backgroundImage),
          'none',
        )
        assert.equal(await area('D1').locator('.sd-corner').count(), 4)
        await area('A').locator('[data-action=collapse]').click()
        assert.equal(await area('A').locator('.sd-corner').count(), 4)
        await execute({ type: 'undo' })
        await execute({ type: 'undo' })
      }
    }
  await use('Non-slicing')
  for (const id of ['E', 'D']) await area(id).locator('[data-action=collapse]').click()
  assert.equal(await area('D').locator('.sd-notch').getAttribute('data-side'), 'left')
  assert.equal(await area('E').locator('.sd-notch').getAttribute('data-side'), 'top')
  await p.screenshot({ path: 'artifacts/pinwheel66.png' })
  console.log('F02 F03 F14 all styles, themes and controller sides')

  await use('Chain')
  const origin = await state()
  const start = await drag(edge('B', 'left'), 234)
  assert.equal(await width(area('B')), 36)
  assert.equal(await area('B').locator('.sd-corner').count(), 0)
  await p.mouse.move(start.x, start.y)
  assert.equal(await width(area('B')), 270)
  await p.mouse.up()
  assert.equal(await state(), origin)
  assert.ok(!(await p.evaluate(() => core.canUndo)))
  await drag(edge('B', 'left'), 234)
  await p.mouse.up()
  assert.equal(await area('B').getAttribute('data-collapsed'), 'true')
  const events = await p.evaluate(() => log)
  assert.equal(events.filter(([name]) => name === 'resizestart').length, 2)
  assert.equal(events.filter(([name]) => name === 'resizeend').length, 2)
  assert.ok(events.some(([name, , preview]) => name === 'resize' && preview))
  assert.equal(events.filter(([name, id]) => name === 'resize' && id === 'B').at(-1)[2], false)
  await execute({ type: 'undo' })
  await p.evaluate(() => renderer.setCollapseSnapThreshold(0))
  const growing = await drag(edge(), 234)
  assert.equal(await width(area('B')), 140)
  await p.mouse.move(growing.x + 337, growing.y)
  assert.equal(await width(area('B')), 37)
  await p.mouse.move(growing.x + 338, growing.y)
  assert.equal(await width(area('B')), 36)
  assert.equal(await area('B').locator('.sd-corner').count(), 0)
  await p.mouse.up()
  assert.equal(await area('B').getAttribute('data-collapsed'), 'true')
  await execute({ type: 'undo' })
  assert.equal(await state(), origin)
  console.log('F04 F10 F17 F18 threshold, reverse, commit, final resize')

  for (const reason of [
    'Escape',
    'pointercancel',
    'lostpointercapture',
    'blur',
    'resize',
    'pagehide',
    'destroy',
  ]) {
    await use()
    const before = await state()
    await drag(edge(), 85)
    if (reason === 'Escape') await p.keyboard.press('Escape')
    else
      await p.evaluate((reason) => {
        if (reason === 'destroy') renderer.destroy()
        else if (reason === 'resize') renderer.root.parentElement.style.width = '930px'
        else if (reason === 'blur' || reason === 'pagehide') window.dispatchEvent(new Event(reason))
        else
          document.querySelector('.sd-plane').dispatchEvent(new PointerEvent(reason, { pointerId: pid }))
      }, reason)
    await p.waitForFunction(() => !renderer.isDragging)
    await p.mouse.up()
    assert.equal(await state(), before, reason)
    assert.deepEqual(
      await p.evaluate(() => [
        core.canUndo,
        log.filter(([k]) => k === 'resizecancel').length,
        log.filter(([k]) => k === 'resizeend').length,
      ]),
      [false, 1, 0],
    )
    assert.equal(await p.locator('.sd-preview,.sd-line,.sd-flight,[data-drag]').count(), 0)
  }
  console.log('F11 F12 F18 seven interruption paths, no residue or history')

  await use('Columns', {}, true)
  const parent = await width(area('A'))
  const child = area('A').locator('.sd-nest')
  await child.locator('[data-action=menu]').click()
  await p.locator('.sd-popup [data-action=vertical]').click()
  const nested = await state()
  await drag(child.locator('[data-edge=right]'), 42)
  await p.mouse.up()
  assert.equal(await width(area('A')), parent)
  assert.notEqual(await state(), nested)
  await execute({ type: 'undo' })
  assert.equal(await state(), nested)
  await execute({ type: 'redo' })
  const saved = await state()
  const childWidth = await width(child)
  await drag(edge(), 64)
  await p.mouse.up()
  await p.waitForFunction(
    (w) => document.querySelector('.sd-nest').getBoundingClientRect().width > w,
    childWidth,
  )
  await execute({ type: 'undo' })
  assert.equal(await state(), saved)
  await execute({ type: 'collapse', id: 'A' })
  await execute({ type: 'restore', id: 'A' })
  assert.equal(await state(), saved)
  console.log('F09 F13 nested drag isolation, undo, parent collapse and restore')

  await use('Grid')
  await execute({ type: 'configure', id: 'A', rules: { capabilities: { split: false } } })
  const guarded = await state()
  await drag(area('A').locator('[data-corner=tl]'), 290, 115)
  assert.match(await p.locator('.sd-hint').textContent(), /Разделение запрещено/)
  await p.mouse.up()
  assert.equal(await state(), guarded)
  await execute({ type: 'configure', id: 'B', rules: { capabilities: { resize: false } } })
  const guardedResize = await state()
  await drag(edge(), 51)
  assert.equal(await width(area('A')), 540)
  await p.mouse.up()
  assert.equal(await state(), guardedResize)
  assert.equal(await p.evaluate(() => log.filter(([k]) => k === 'resizestart').length), 0)
  console.log('F16 F17 denied split and neighbour resize leave the layout untouched')
  for (const mode of ['default', 'disabled', 'custom']) {
    await use('Grid', { doubleClickBoundary: mode === 'disabled' ? false : undefined })
    if (mode === 'custom')
      await p.evaluate(() => {
        use({
          width: 1080,
          height: 680,
          layout: 'Grid',
          options: { doubleClickBoundary: (e) => (window.custom = e.id) },
        })
      })
    await execute({ type: 'resize', scope: 'segment', id: 'A', side: 'right', at: 680 })
    const old = await state()
    await edge().dblclick()
    if (mode === 'default') {
      assert.equal(await width(area('A')), 540)
      await execute({ type: 'undo' })
    } else if (mode === 'custom') assert.equal(await p.evaluate(() => window.custom), 'A')
    assert.equal(await state(), old)
  }
  assert.deepEqual(errors, [])
  console.log('F06 F19 double-click, disabled and custom callback')
} finally {
  await browser.close()
}
