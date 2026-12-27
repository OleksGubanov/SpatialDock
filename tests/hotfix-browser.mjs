import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 950 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(3500)
  const css = await Promise.all(
    ['base', 'light', 'dark'].map((n) => readFile('dist/themes/' + n + '.css', 'utf8')),
  )
  await page.setContent('<style>body{margin:0}' + css.join('\n') + '</style><body></body>')
  const bundle = await build({ entryPoints: ['tests/fixture.js'], bundle: true, write: false })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const load = async (layout, algorithm = 'proportional', vertical = false) => {
    await page.evaluate(
      ({ layout, algorithm, vertical }) => {
        use({ layout, width: 1200, height: 840, options: { algorithm, snapThreshold: 0 } })
        const s = core.layout
        for (const [i, a] of s.areas.entries()) {
          if (vertical) a.rect = { left: 0, right: 1200, top: i * 210, bottom: (i + 1) * 210 }
          a.content = 't' + i
          a.pins = ['t4', 't5']
        }
        if (!core.load(JSON.stringify(s)).ok) throw Error('load')
        window.fields = Array.from(document.querySelectorAll('textarea'))
        fields.forEach((el, i) => (el.value = 'unsaved ' + i))
        window.removed = []
        core.beforeRemove((items, cmd) => {
          removed.push([cmd.type, cmd.mergeTarget, items.map((a) => a.id)])
        })
      },
      { layout, algorithm, vertical },
    )
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  const state = () => page.evaluate(() => core.serialize())
  const history = async (type) =>
    assert.ok(await page.evaluate((type) => core.execute({ type }).ok, type))
  const panel = (id) => page.locator('.sd-area[data-id=' + id + ']')
  const center = async (node) => {
    const r = await node.boundingBox()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }
  const begin = async (node, point) => {
    await page.mouse.move(...(await center(node)))
    await page.mouse.down()
    await page.mouse.move(...point, { steps: 6 })
  }
  const cancel = async () => {
    await page.keyboard.press('Escape')
    await page.mouse.up()
  }
  const rects = () =>
    page
      .locator('.sd-area:not([data-flight=away])')
      .evaluateAll((nodes) =>
        nodes.map((n) => [
          n.dataset.id,
          n.offsetLeft,
          n.offsetTop,
          n.offsetWidth,
          n.offsetHeight,
          n.dataset.collapsed,
        ]),
      )
  const checkFields = async () =>
    assert.ok(
      await page.evaluate(() =>
        fields.every(
          (f, i) =>
            f === document.querySelector('[data-id=' + String.fromCharCode(65 + i) + '] textarea') &&
            f.value === 'unsaved ' + i,
        ),
      ),
    )
  for (const side of ['left', 'right', 'top', 'bottom']) {
    const vertical = ['top', 'bottom'].includes(side)
    const near = ['left', 'top'].includes(side)
    const id = near ? 'C' : 'B'
    await load('Chain', 'proportional', vertical)
    const edge = panel(id).locator('[data-edge=' + side + ']')
    const [x, y] = await center(edge)
    const original = await rects(),
      saved = await state()
    const axis = vertical ? 2 : 1
    const ends = (rows) => rows.flatMap((row) => [row[axis], row[axis] + row[axis + 2]])
    const anchor = (near ? 2 : 1) * 2 + Number(near)
    const move = async (d) => {
      await page.mouse.move(x + (vertical ? 0 : d), y + (vertical ? d : 0))
      await page.evaluate(() => new Promise(requestAnimationFrame))
      const now = await rects()
      assert.equal(ends(now)[anchor], ends(original)[anchor])
      assert.deepEqual(
        now.map((r) => [r[3 - axis], r[5 - axis]]),
        original.map((r) => [r[3 - axis], r[5 - axis]]),
      )
      return now
    }
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (const sign of [-1, 1]) {
      let prev = ends(original)
      for (const d of [1, 65, 112, 122, 149, 176, 181, 195, 203, 210, 224, 258, 265, 311]) {
        const cur = ends(await move(sign * d))
        assert.ok(
          cur.every((v, i) => (v - prev[i]) * sign >= 0),
          side + ' ' + sign * d,
        )
        prev = cur
      }
      assert.deepEqual(await move(0), original)
    }
    const d = near ? -75 : 75
    const preview = await move(d)
    await page.keyboard.down('Shift')
    assert.notDeepEqual(await rects(), preview)
    await page.keyboard.up('Shift')
    assert.deepEqual(await rects(), preview)
    assert.equal(await state(), saved)
    await cancel()
    assert.deepEqual(await rects(), original)
    assert.equal(await state(), saved)
    await page.mouse.move(x, y)
    await page.mouse.down()
    const final = await move(-d)
    await page.mouse.up()
    assert.deepEqual(await rects(), final)
    await history('undo')
    assert.equal(await state(), saved)
    await checkFields()
    await history('redo')
    assert.deepEqual(await rects(), final)
  }
  console.log(
    'H1 four real edge handles, both directions, stable opposite, monotonic neighbours, Shift, Esc, history',
  )
  for (const algorithm of ['proportional', 'sequential']) {
    for (const [layout, from, to, corner] of [
      ['Columns', 'A', 'B', 'tr'],
      ['Columns', 'B', 'A', 'bl'],
      ['Grid', 'A', 'C', 'br'],
      ['Grid', 'D', 'B', 'tl'],
      ['Chain', 'B', 'C', 'tr'],
    ]) {
      await load(layout, algorithm)
      const saved = await state(),
        original = await rects()
      const target = await center(panel(to))
      const drag = () => begin(panel(from).locator('[data-corner=' + corner + ']'), target)
      await drag()
      assert.equal(
        await page.locator('.sd-hint[data-closing=' + to + ']').count(),
        1,
        layout + ' ' + from + ' → ' + to,
      )
      assert.equal(await page.locator('.sd-preview[data-operation=join]').count(), 1)
      const preview = await rects()
      assert.equal(preview.length, original.length - 1)
      assert.equal(await state(), saved)
      await cancel()
      assert.deepEqual(await rects(), original)
      assert.equal(await state(), saved)
      assert.equal(await page.evaluate(() => core.canUndo || removed.length > 0), false)
      await checkFields()
      await drag()
      await page.mouse.up()
      assert.deepEqual(await rects(), preview)
      assert.equal(await panel(to).count(), 0)
      assert.equal(await page.locator('[data-collapsed=true]').count(), 0)
      assert.deepEqual(await page.evaluate(() => removed), [['expand', to, [to]]])
      const after = await state()
      const before = JSON.parse(saved)
      const expected = before.areas.find((a) => a.id === from)
      const other = before.areas.find((a) => a.id === to)
      for (const k of ['left', 'top']) expected.rect[k] = Math.min(expected.rect[k], other.rect[k])
      for (const k of ['right', 'bottom']) expected.rect[k] = Math.max(expected.rect[k], other.rect[k])
      assert.deepEqual(
        JSON.parse(after).areas,
        before.areas.filter((a) => a.id !== to),
      )
      assert.equal(
        await panel(from).locator('textarea').inputValue(),
        'unsaved ' + (from.charCodeAt(0) - 65),
      )
      await history('undo')
      assert.equal(await state(), saved)
      assert.equal(await page.evaluate(() => core.canUndo), false)
      await checkFields()
      await history('redo')
      assert.equal(await state(), after)
      assert.deepEqual(await rects(), preview)
    }
    await load('Columns', algorithm)
    const corner = panel('A').locator('[data-corner=tr]')
    const original = await state()
    const target = await center(panel('B'))
    await begin(corner, [720, 55])
    assert.equal(await page.locator('[data-closing]').count(), 0)
    await page.mouse.move(...target)
    assert.equal(await page.locator('[data-closing=B]').count(), 1)
    await page.mouse.move(720, 55)
    assert.equal(await page.locator('[data-closing]').count(), 0)
    await cancel()
    assert.equal(await state(), original)
    await page.evaluate(() => core.beforeRemove(() => false))
    await begin(corner, target)
    await page.mouse.up()
    assert.equal(await state(), original)
    await checkFields()
    assert.equal(await page.evaluate(() => core.canUndo), false)
    for (const restricted of ['collapsed', 'protected']) {
      await load('Columns', algorithm)
      assert.ok(
        await page.evaluate(
          (restricted) =>
            core.execute(
              restricted === 'collapsed'
                ? { type: 'collapse', id: 'B', orientation: 'vertical' }
                : { type: 'configure', id: 'B', rules: { capabilities: { close: false } } },
            ).ok,
          restricted,
        ),
      )
      const saved = await state(),
        initial = await rects()
      await begin(corner, await center(panel('B')))
      assert.equal(await page.locator('.sd-preview[data-invalid]').count(), 1)
      await page.mouse.up()
      assert.equal(await state(), saved)
      assert.deepEqual(await rects(), initial)
    }
  }
  console.log(
    'H2 corner to centre without Shift, both algorithms, exact union, cancellation, veto, protected and collapsed targets, editor DOM, undo/redo',
  )
  for (const locale of ['ru', 'en'])
    for (const content of ['t1', null, 'missing-editor-82']) {
      await load('T-junction')
      const uuid = 'a85f934e-24ea-4c91-a5d6-df8f73ef7563'
      await page.evaluate(
        ({ uuid, content, locale }) => {
          const s = core.layout
          s.areas[1].id = uuid
          s.areas[1].content = content
          if (!core.load(JSON.stringify(s)).ok) throw Error('fixture')
          renderer.setLocale(locale)
          renderer.setTheme(locale === 'ru' ? 'dark' : 'light')
        },
        { uuid, content, locale },
      )
      const original = await state()
      const handle = panel('A').locator('[data-corner=tr]')
      await begin(handle, await center(panel(uuid)))
      assert.equal(await page.locator('.sd-hint[data-closing]').count(), 0)
      await page.keyboard.down('Shift')
      const hint = page.locator('.sd-hint[data-closing]')
      const message = await hint.innerText()
      console.log(locale, content, message)
      assert.equal(await hint.getAttribute('data-closing'), uuid)
      assert.ok(!message.includes(uuid) && !message.includes('missing-editor-82'))
      assert.ok(message.startsWith(locale === 'ru' ? 'Объединить доки' : 'Merge docks'))
      assert.equal(message.includes('Orion'), content === 't1')
      assert.ok(
        await hint.evaluate(
          (n) => getComputedStyle(n).color === getComputedStyle(n.closest('.sd-root')).color,
        ),
      )
      await page.keyboard.up('Shift')
      assert.equal(await hint.count(), 0)
      await cancel()
      assert.equal(await state(), original)
    }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
