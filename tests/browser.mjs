import { routes, carried } from './routes.mjs'
import { activity, tips, pointerAPI } from './interaction.mjs'
import { edges } from './edges.mjs'
import { scale } from './scale.mjs'
import { invalidDrop, transactions, stripGestures } from './transaction.mjs'
import { globalStyles, themeControls } from './appearance.mjs'
import { picker } from './picker.mjs'
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { mkdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const launch = process.env.CHROMIUM
  ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] }
  : {}
const browser = await chromium.launch(launch)
console.log('Chromium', browser.version())
const errors = []
await mkdir('artifacts', { recursive: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
context.on('page', (tab) => {
  tab.setDefaultTimeout(4000)
  tab.on('pageerror', (error) => {
    console.error(error)
    errors.push(error.message)
  })
})
const p = await context.newPage()
const shot = async (name) => p.screenshot({ path: 'artifacts/' + name + '.png', animations: 'disabled' })
const panels = () => p.locator('main > section:visible .sd-area:visible')
const panel = (id) => p.locator('main > section:visible .sd-area[data-id="' + id + '"]')
const action = (node, key) => node.locator('[data-action="' + key + '"]').first()
const cmd = async (node, key) => {
  await action(node, 'menu').click()
  await p.locator('.sd-popup [data-action="' + key + '"]').click()
}
const corner = (node, name) => node.locator('[data-corner=' + name + ']')
const centre = async (loc) => {
  const b = await loc.boundingBox()
  return [b.x + b.width / 2, b.y + b.height / 2]
}
const begin = async (loc, pos) => {
  await p.mouse.move(...(await centre(loc)))
  await p.mouse.down()
  await p.mouse.move(...pos, { steps: 6 })
}
const drag = async (loc, pos, name) => {
  await begin(loc, pos)
  assert.ok(await p.locator('.sd-preview').count(), name + ' preview')
  if (name) await shot(name)
  await p.mouse.up()
  assert.equal(await p.locator('.sd-preview').count(), 0)
}
const layout = async (name) => p.locator('nav [data-name="' + name + '"]').click()
const reset = async () => p.locator('#reset').click()
const rect = async (node) =>
  node.evaluate((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight])
try {
  await p.goto(pathToFileURL('site/index.html').href)
  await panels().first().waitFor()
  assert.equal(await panels().count(), 1)
  await shot('single-dark')
  assert.equal(await p.locator('meta[name=spatialdock-version]').getAttribute('content'), '26.7.0')
  assert.equal(await action(panel('A'), 'collapse').count(), 0)
  await p.locator('#settings').click()
  await p.locator('[name=showCollapse]').check()
  await p.locator('#preferences summary').filter({ hasText: 'Уголки' }).click()
  for (const style of ['integrated', 'double-stroke', 'external']) {
    await p.locator('#preferences [name=cornerStyle]').selectOption(style)
    await panel('A').and(p.locator('[data-corner-style=' + style + ']')).waitFor()
    assert.equal(await p.locator('[name=corner]').isVisible(), style !== 'external')
  }
  await p.locator('#preferences summary').filter({ hasText: 'Уголки' }).click()
  await p.locator('#dismiss').click()
  for (const side of ['tl', 'br', 'tr', 'bl']) {
    for (const axis of ['x', 'y']) {
      await reset()
      const node = panel('A'),
        handle = corner(node, side)
      const [x, y] = await centre(handle)
      const pos = [
        x + (side.endsWith('l') ? 1 : -1) * (axis === 'x' ? 390 : 28),
        y + (side.startsWith('t') ? 1 : -1) * (axis === 'y' ? 230 : 28),
      ]
      await drag(handle, pos, side === 'tl' ? 'split-' + axis : null)
      assert.equal(await panels().count(), 2)
      const [a, b] = await panels().all()
      const r = await rect(a),
        s = await rect(b)
      assert.equal(axis === 'x' ? r[3] : r[2], axis === 'x' ? s[3] : s[2])
      assert.ok(Math.abs((axis === 'x' ? s[2] : s[3]) - (axis === 'x' ? 390 : 230)) < 12)
    }
  }
  console.log('SD-01 all 8 corner gestures')
  await reset()
  for (const method of ['esc', 'pointercancel', 'lostpointercapture']) {
    await begin(corner(panel('A'), 'tl'), [366, 152])
    assert.equal(await p.locator('.sd-preview').count(), 1)
    if (method === 'esc') await p.keyboard.press('Escape')
    else
      await p.locator('.sd-plane:visible').evaluate((node, method) => {
        const pointerId = [1, 2, 3].find((id) => node.hasPointerCapture(id))
        if (!pointerId) throw Error('pointer is not captured')
        if (method === 'pointercancel')
          node.dispatchEvent(new PointerEvent('pointercancel', { pointerId }))
        else node.releasePointerCapture(pointerId)
      }, method)
    await p.mouse.move(400, 169)
    await p.mouse.up()
    assert.equal(await panels().count(), 1)
    assert.equal(await p.locator('.sd-preview').count(), 0)
  }
  await action(panel('A'), 'menu').click()
  await action(panel('A'), 'menu').click()
  assert.equal(await p.locator('.sd-popup').count(), 0)
  await cmd(panel('A'), 'vertical')
  const halves = await panels().all()
  assert.ok(Math.abs((await rect(halves[0]))[2] - (await rect(halves[1]))[2]) <= 1)
  await p.locator('#undo').click()
  assert.equal(await panels().count(), 1)
  await p.locator('#redo').click()
  assert.equal(await panels().count(), 2)
  await p.keyboard.down('Shift')
  await drag(corner(panel('A'), 'tr'), await centre(halves[1]), 'join')
  await p.keyboard.up('Shift')
  assert.equal(await panels().count(), 1)
  await action(panel('A'), 'collapse').click()
  assert.equal(await panels().count(), 2)
  assert.equal(await action(panel('A'), 'collapse').getAttribute('title'), 'Развернуть док')
  await shot('collapsed')
  await action(panel('A'), 'collapse').click()
  assert.equal(await panels().count(), 2)
  assert.equal(await action(panel('A'), 'collapse').getAttribute('title'), 'Свернуть док')
  await layout('T-junction')
  const initial = await rect(panel('A'))
  await drag(corner(panel('C'), 'tl'), await centre(panel('A')), 'partial')
  assert.equal(await panels().count(), 3)
  assert.ok((await rect(panel('C')))[2] > initial[2])
  await p.locator('#undo').click()
  await drag(panel('A').locator('[data-edge=right]'), [500, 355], 'resize')
  assert.equal((await rect(panel('C')))[0], (await rect(panel('B')))[0])
  assert.ok((await rect(panel('C')))[0] < 550)
  for (const name of ['Columns', 'T-junction']) {
    await layout(name)
    assert.ok(
      await panels().evaluateAll((nodes) =>
        nodes.every((node) =>
          [...node.querySelectorAll('.sd-corner')].every((c) => {
            const r = c.getBoundingClientRect()
            return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === c
          }),
        ),
      ),
    )
  }
  await layout('Grid')
  const unique = await panels().evaluateAll((nodes) =>
    nodes.flatMap((a) =>
      [...a.querySelectorAll('.sd-corner')].map((c) => {
        const r = c.getBoundingClientRect()
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === c
      }),
    ),
  )
  assert.equal(unique.length, 16)
  assert.ok(unique.every(Boolean))
  await begin(corner(panel('A'), 'br'), await centre(panel('D')))
  // One dominant axis, no implicit closure of the intersected neighbour.
  assert.equal(await p.locator('.sd-preview[data-operation=join]').count(), 1)
  assert.equal(await p.locator('[data-closing]').count(), 0)
  await shot('projected')
  await p.keyboard.press('Escape')
  await p.mouse.up()
  assert.equal(await panels().count(), 4)
  const oldD = await rect(panel('D'))
  await drag(action(panel('A'), 'grip'), await centre(panel('D')), 'swap')
  assert.deepEqual(await rect(panel('A')), oldD)
  await reset()
  const t = await panel('D').boundingBox()
  await drag(action(panel('A'), 'grip'), [t.x + 24, t.y + t.height / 2], 'dock')
  assert.equal(await panels().count(), 4)
  assert.notDeepEqual(await rect(panel('A')), [0, 0, oldD[2], oldD[3]])
  console.log('SD-02–06 corner hit tests, join, expand, resize, swap, docking, cancellation')
  await layout('Non-slicing')
  await action(panel('B'), 'menu').click()
  assert.equal(await p.getByRole('menuitem').count(), 10)
  await shot('commands-dark')
  await p.keyboard.press('Escape')
  const baseline = await rect(panel('B'))
  await cmd(panel('B'), 'maximize')
  assert.equal(await panels().count(), 1)
  assert.equal(await panel('B').locator('.sd-corner').count(), 0)
  assert.equal(await action(panel('B'), 'maximize').count(), 0)
  await action(panel('B'), 'menu').click()
  assert.equal(
    await p.locator('.sd-popup [data-action=maximize]').getAttribute('title'),
    'Вернуть раскладку',
  )
  await p.keyboard.press('Escape')
  await shot('maximize')
  await p.setViewportSize({ width: 900, height: 740 })
  await p.waitForTimeout(80)
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.waitForTimeout(80)
  await cmd(panel('B'), 'maximize')
  assert.deepEqual(baseline, await rect(panel('B')))
  await cmd(panel('B'), 'focus')
  await p.locator('.sd-exit').waitFor()
  assert.equal(await p.locator('.sd-notch:visible').count(), 0)
  await shot('focus')
  assert.deepEqual(await panel('B').locator('.sd-content').boundingBox(), {
    x: 0,
    y: 0,
    width: 1280,
    height: 800,
  })
  await p.locator('.sd-exit').click()
  await p.waitForTimeout(80)
  assert.deepEqual(baseline, await rect(panel('B')))
  await cmd(panel('B'), 'focus')
  await p.keyboard.press('Escape')
  assert.equal(await panels().count(), 5)
  await p.locator('#theme').click()
  await shot('non-slicing-light')
  assert.deepEqual(await rect(panel('B')), baseline)
  await p.locator('#settings').click()
  assert.equal(await p.locator('aside :is([name=id],[name=side],[name=align],#individual)').count(), 0)
  await shot('settings')
  await p.locator('#dismiss').click()
  await action(panel('C'), 'menu').click()
  await p.selectOption('.sd-style [name=side]', 'bottom')
  await p.selectOption('.sd-style [name=align]', 'end')
  await p.keyboard.press('Escape')
  await p.reload()
  await panel('C').waitFor()
  assert.equal(await panel('C').locator('.sd-notch').getAttribute('data-side'), 'bottom')
  assert.equal(await panel('A').locator('.sd-notch').getAttribute('data-side'), 'top')
  await layout('Single')
  assert.equal(await panels().count(), 2)
  await reset()
  await cmd(panel('A'), 'close')
  assert.equal(await panels().count(), 1)
  assert.equal(await panel('A').count(), 0)
  await layout('Non-slicing')
  assert.equal(await panels().count(), 5)
  assert.equal(await p.locator('main .sd-content > *').count(), 0)
  console.log('SD-09–11, CH-01,09,10,12 themes, focus, restore, persistence, independent settings')
  await picker(p, panel, action, shot)
  await themeControls(p, panel, action, shot)
  await edges(p, panel, layout, begin, shot)
  const js = await build({
    entryPoints: ['tests/fixture.js'],
    bundle: true,
    write: false,
    format: 'iife',
  })
  const styles = await Promise.all(
    ['base', 'dark', 'light'].map((key) => readFile('src/themes/' + key + '.css', 'utf8')),
  )
  await p.goto('about:blank')
  await p.setContent('<style>body{margin:0}' + styles.join('\n') + '</style><body></body>')
  await p.addScriptTag({ content: js.outputFiles[0].text })
  const use = (opts) => p.evaluate((o) => window.use(o), opts)
  const exec = async (command) => {
    const result = await p.evaluate((c) => window.core.execute(c), command)
    assert.equal(result.ok, true, result.reason)
    return result.layout
  }
  const content = () => p.locator('textarea:visible').first()
  const first = p.locator('.sd-area[data-id=A]').first()
  const selector = action(first, 'selector')
  const state = () => p.evaluate(() => window.core.layout.areas[0])
  await activity(p, use, shot)
  await pointerAPI(p)
  await tips(p, use, begin, shot)
  await routes(p, use, begin, shot)
  await carried(p, use, begin, shot)
  await transactions(p, use, begin, shot)
  await stripGestures(p, use, exec, shot)
  await invalidDrop(p, use, exec, begin, shot)
  await globalStyles(p, use, exec, begin, shot)
  await use({ width: 340, height: 400 })
  await p.evaluate(() => {
    const btn = document.createElement('button')
    btn.id = 'foreign'
    btn.dataset.action = 'close'
    btn.textContent = 'Foreign'
    document.querySelector('.sd-content').prepend(btn)
    btn.click()
    btn.remove()
  })
  assert.equal((await state()).id, 'A')
  await content().fill('State A')
  const instance = await content().getAttribute('data-instance')
  const saved = await rect(first)
  await selector.click()
  const popup = p.locator('.sd-popup')
  const bb = await popup.boundingBox()
  assert.ok(bb.x >= 0 && bb.x + bb.width <= 1280 && bb.width > 340)
  await shot('palette')
  const entry = popup.locator('[data-content=t1]')
  await entry.click({ button: 'right' })
  assert.deepEqual((await state()).pins, ['t1'])
  assert.equal((await state()).content, 't0')
  assert.ok(await entry.isVisible())
  await entry.click({ button: 'right' })
  assert.deepEqual((await state()).pins, [])
  await p.locator('.sd-popup input').fill('Orion')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Shift+F10')
  assert.deepEqual((await state()).pins, ['t1'])
  assert.equal(await entry.evaluate((n) => n === document.activeElement), true)
  await p.keyboard.press('Escape')
  await action(first, 'select').click()
  assert.notEqual(await content().getAttribute('data-instance'), instance)
  await content().fill('State B')
  await selector.click()
  await p.locator('.sd-popup input').fill('Карта')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  assert.equal(await content().inputValue(), 'State A')
  assert.equal(await content().getAttribute('data-instance'), instance)
  assert.deepEqual(await rect(first), saved)
  await selector.click()
  await p.keyboard.press('Escape')
  assert.ok(await selector.evaluate((n) => document.activeElement === n))
  for (let i = 1; i < 22; i++) await exec({ type: 'pin', id: 'A', pinned: true, content: 't' + i })
  assert.equal((await state()).pins.length, 21)
  await action(first, 'pins').click()
  assert.equal(await popup.locator('.sd-entry').count(), 21)
  await shot('overflow')
  await p.keyboard.press('Escape')
  assert.ok(await action(first, 'menu').isVisible())
  await action(first, 'collapse').click()
  assert.equal(await first.locator('textarea:visible').count(), 0)
  await action(first, 'collapse').click()
  assert.equal(await content().inputValue(), 'State A')
  console.log('CH-05–08 selector, pin toggles, keyboard, overflow and instance reuse')
  await use({ width: 720, height: 540 })
  await content().fill('One')
  await exec({ type: 'pin', id: 'A', content: 't1', pinned: true })
  await cmd(first, 'vertical')
  for (const n of await p.locator('.sd-area').all()) await cmd(n, 'horizontal')
  assert.equal(await p.locator('[data-type=t0]').count(), 4)
  assert.equal(await p.locator('.sd-controls [data-content=t1]').count(), 4)
  assert.equal(
    new Set(await p.locator('textarea').evaluateAll((ns) => ns.map((n) => n.dataset.instance))).size,
    4,
  )
  assert.deepEqual((await p.locator('textarea').evaluateAll((ns) => ns.map((n) => n.value))).sort(), [
    '',
    '',
    '',
    'One',
  ])
  await p.setViewportSize({ width: 390, height: 500 })
  await use({ width: 360, height: 470, options: { palette: { width: 480, layout: 'columns' } } })
  await exec({ type: 'control', id: 'A', patch: { side: 'bottom', align: 'end' } })
  await selector.click()
  const flipped = await popup.boundingBox()
  assert.ok(
    flipped.y >= 0 &&
      flipped.x >= 0 &&
      flipped.x + flipped.width <= 390 &&
      flipped.y + flipped.height <= 500,
  )
  await shot('palette-narrow')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1280, height: 800 })
  await use({ layout: 'Columns', width: 920, height: 540 })
  await content().fill('unchanged')
  const original = await content().getAttribute('data-instance')
  await exec({ type: 'pin', id: 'A', content: 't1', pinned: true })
  await exec({ type: 'swap', id: 'A', target: 'B' })
  assert.equal(await content().getAttribute('data-instance'), original)
  await exec({ type: 'replaceContentReference', id: 'B', content: 't0' })
  assert.equal(
    new Set(await p.locator('textarea').evaluateAll((ns) => ns.map((n) => n.dataset.instance))).size,
    2,
  )
  for (const kind of ['copy', 'newWindow', 'detach']) {
    const wait = p.waitForEvent('popup')
    await cmd(first, kind)
    const child = await wait
    await child.locator('textarea').waitFor()
    const field = child.locator('textarea')
    assert.equal(await field.getAttribute('data-type'), 't0')
    assert.equal(await child.locator('[data-action=select]').count(), kind === 'newWindow' ? 0 : 1)
    assert.equal((await field.getAttribute('data-instance')) === original, kind === 'detach')
    assert.equal(await field.inputValue(), kind === 'detach' ? 'unchanged' : '')
    assert.equal(await first.count(), kind === 'detach' ? 0 : 1)
    await child.locator('[data-action=menu]').click()
    await child.locator('.sd-popup [data-action=horizontal]').click()
    assert.equal(await child.locator('.sd-area').count(), 2)
    await child.screenshot({ path: 'artifacts/window-' + kind + '.png' })
    await child.close()
  }
  assert.equal(await first.count(), 0)
  await use()
  await p.evaluate(() => {
    window.open = () => null
  })
  await cmd(first, 'detach')
  assert.equal(await first.count(), 1)
  assert.ok((await p.locator('[role=status]').textContent()).includes('Окно не открыто'))
  await use({ nested: true })
  await p.locator('.sd-nest .sd-area').waitFor()
  await cmd(p.locator('.sd-nest .sd-area'), 'vertical')
  assert.equal((await state()).child.areas.length, 2)
  assert.equal(await p.locator('body > div > .sd-root > .sd-plane > .sd-area').count(), 1)
  const nested = p.locator('.sd-nest .sd-area[data-id=A]')
  const parentRect = await rect(first)
  const child = (await state()).child
  await cmd(nested, 'collapse')
  const folded = (await state()).child
  assert.equal(folded.areas.length, 2)
  assert.equal(folded.areas[1].rect.left, 0)
  assert.equal(folded.areas[1].rect.right, folded.width)
  assert.deepEqual(await rect(first), parentRect)
  await cmd(nested, 'collapse')
  assert.deepEqual((await state()).child, child)
  await cmd(nested, 'collapse')
  await cmd(p.locator('.sd-nest .sd-area[data-collapsed=false]'), 'collapse')
  assert.equal((await state()).child.areas.length, 3)
  assert.equal(await p.evaluate(() => core.layout.areas.length), 1)
  assert.deepEqual(await rect(first), parentRect)
  console.log('SD-07,08 separate windows, blocked popup, external DOM and nested split/collapse')
  await p.setViewportSize({ width: 1320, height: 1920 })
  let count = 0
  for (const theme of ['dark', 'light'])
    for (const order of ['forward', 'reverse'])
      for (const folded of [false, true]) {
        const rows = await p.evaluate((args) => window.matrix(...args), [theme, order, folded])
        for (const r of rows) assert.ok(r.digits.every(Boolean), JSON.stringify(r))
        count += rows.length
        await p.screenshot({
          path: 'artifacts/matrix-' + [theme, order, folded ? 'strip' : 'normal'].join('-') + '.png',
          clip: { x: 0, y: 0, width: 1320, height: 1534 },
        })
      }
  assert.equal(count, 96)
  for (const theme of ['dark', 'light'])
    for (const order of ['forward', 'reverse'])
      for (const folded of [false, true])
        for (const display of ['icon', 'text']) {
          const rows = await p.evaluate(
            (args) => window.matrix(...args),
            [theme, order, folded, false, display],
          )
          for (const r of rows)
            assert.ok(r.digits.every(Boolean), JSON.stringify({ display, theme, order, folded, r }))
          count += rows.length
        }
  assert.equal(count, 288)
  for (const theme of ['dark', 'light']) {
    const rows = await p.evaluate((t) => window.matrix(t, 'forward', false, true), theme)
    await shot('vertical-' + theme)
    for (const r of rows) assert.ok(r.digits.every(Boolean), JSON.stringify(r))
  }
  console.log('CH-01–04,09,12 checked 288 placements + 30 vertical/display cases')
  await scale(browser)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
