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
  p.setDefaultTimeout(4000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL('site/index.html').href)
  const settings = p.locator('#settings')
  const field = (name) => p.locator('#preferences [name=' + name + ']')
  const a = p.locator('section:visible [data-id=A]')
  await p.locator('[data-name=Grid]').click()
  await a.locator('[data-action=selector]').click()
  await p.locator('.sd-popup [data-content=notes]').click({ button: 'right' })
  await p.keyboard.press('Escape')
  await settings.click()
  const cube = p.locator('#controller-positions [role=radiogroup]').first()
  await cube.getByRole('radio').first().focus()
  await p.keyboard.press('ArrowRight')
  assert.equal(await cube.getByRole('radio').nth(1).getAttribute('aria-checked'), 'true')
  await field('order').selectOption('reverse')
  await field('display').selectOption('icon')
  if (!(await p.locator('#gestures').evaluate((d) => d.open)))
    await p.locator('#gestures > summary').click()
  await field('segmentModifier').selectOption('Control')
  await field('locale').selectOption('en')
  await p.reload()
  await settings.click()
  assert.equal(await field('locale').inputValue(), 'en')
  assert.equal(await field('segmentModifier').inputValue(), 'Control')
  assert.equal(await field('resizeModifier').inputValue(), 'Shift')
  assert.equal(await field('order').inputValue(), 'reverse')
  assert.equal(await a.locator('.sd-controls button').first().getAttribute('data-action'), 'menu')
  assert.equal(await a.locator('.sd-title').count(), 0)
  assert.equal(await cube.getByRole('radio').nth(1).getAttribute('aria-checked'), 'true')
  await p.locator('#frame summary').click()
  const metrics = await p.evaluate(() =>
    ['radius', 'interactiveMinimum', 'strip'].map((name) => {
      const range = document
        .querySelector('[name=' + name + ']')
        .closest('.pref')
        .querySelector('[type=range]')
      return [range.min, range.max, range.step, range.offsetWidth]
    }),
  )
  assert.ok(metrics.every((m) => m.join() === metrics[0].join()))
  await field('radius').fill('24')
  await field('interactiveMinimum').fill('56')
  await field('strip').fill('20')
  await p.waitForFunction(() => document.querySelector('#effective-sizes').textContent.includes('56 px'))
  const foreign = await p.evaluate(() =>
    Array.from(document.querySelectorAll('body *:not(script,style,svg)')).flatMap((el) => {
      if (el.closest('[name=locale]')) return []
      return [
        el.title,
        el.getAttribute('aria-label'),
        el.placeholder,
        ...Array.from(el.childNodes)
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent),
      ].filter((s) => typeof s === 'string' && /[а-яё]/i.test(s))
    }),
  )
  assert.deepEqual(foreign, [])
  await p.locator('#dismiss').click()
  await a.locator('[data-action=menu]').click()
  const popup = p.locator('.sd-popup')
  assert.deepEqual(await popup.evaluate((n) => [...n.children].map((e) => e.className)), [
    'sd-editors',
    'sd-actions',
    'sd-style',
  ])
  assert.equal(await popup.locator('.sd-editors button').first().innerText(), 'All editors')
  assert.equal(await popup.locator('.sd-editors button').last().innerText(), 'Notes')
  assert.equal(await popup.locator('.sd-actions .sd-sep').count(), 4)
  assert.doesNotMatch(await popup.innerText(), /[а-яё]/i)
  const boxes = await popup
    .locator('[role=radiogroup]')
    .evaluateAll((nodes) => nodes.map((n) => [n.offsetWidth, n.offsetHeight, n.children.length]))
  assert.equal(boxes.length, 4)
  assert.ok(boxes.every(([w, h, n]) => w === h && h === boxes[0][0] && n === 6))
  await popup.locator('.sd-editors [data-action=select]').click()
  assert.equal(await a.locator('[data-action=selector]').getAttribute('title'), 'Notes')
  await settings.click()
  await field('locale').selectOption('ru')
  await p.locator('#dismiss').click()
  assert.equal(await a.locator('[data-action=selector]').getAttribute('title'), 'Заметки')
  await p.setViewportSize({ width: 360, height: 530 })
  await a.locator('[data-action=menu]').click()
  assert.ok(await popup.evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
  await popup.locator('[data-state=collapsed] [data-side=right]').last().click()
  await p.keyboard.press('Escape')
  console.log('F30 F32 F33 F35–38 live locale, migration, pinned editors, global settings, narrow menu')
  await p.setViewportSize({ width: 1280, height: 800 })
  const bundle = await build({ entryPoints: ['tests/fixture.js'], bundle: true, write: false })
  const css = await Promise.all(
    ['base', 'light', 'dark'].map((n) => readFile('dist/themes/' + n + '.css', 'utf8')),
  )
  await p.goto('about:blank')
  await p.setContent('<style>body{margin:0}' + css.join('') + '</style><body></body>')
  await p.addScriptTag({ content: bundle.outputFiles[0].text })
  const results = await p.evaluate(() => {
    const results = []
    for (const theme of ['dark', 'light'])
      for (const cornerStyle of ['external', 'integrated', 'double-stroke']) {
        const positions = {
          expanded: { side: 'bottom', align: 'end' },
          expandedAlternate: { side: 'right', align: 'center' },
          collapsed: { side: 'top', align: 'center' },
          collapsedAlternate: { side: 'left', align: 'start' },
        }
        use({
          width: 800,
          height: 300,
          options: {
            theme,
            controllerPositions: positions,
            appearance: { cornerStyle, sizes: { radius: 24 } },
          },
        })
        const snapshot = core.serialize()
        const check = (w, h, side, full) => {
          Object.assign(renderer.root.parentNode.style, { width: w + 'px', height: h + 'px' })
          renderer.refresh()
          const frame = renderer.root.querySelector('.sd-frame'),
            bar = frame.querySelector('.sd-notch'),
            title = frame.querySelector('.sd-title')
          if (
            getComputedStyle(frame).borderRadius !== '24px' ||
            Math.min(frame.offsetWidth, frame.offsetHeight) < 48
          )
            throw Error('radius')
          if (side && bar.dataset.side !== side) throw Error('side ' + bar.dataset.side)
          if (title && title.scrollWidth > title.clientWidth) throw Error('clipped title')
          if (full !== undefined && Boolean(title) !== full) throw Error('text ' + w + ' ' + h)
          if (
            !title &&
            bar.querySelector('[data-action=selector]') &&
            !bar.querySelector('[data-action=selector] .flag')
          )
            throw Error('fallback')
          if (snapshot !== core.serialize() || core.canUndo) throw Error('history')
        }
        check(620, 250, 'bottom', true)
        check(230, 160, 'bottom', false)
        check(90, 640, 'right', true)
        check(90, 240, 'right', false)
        check(24, 24, undefined, false)
        check(620, 250, 'bottom', true)
        for (const orientation of ['horizontal', 'vertical']) {
          if (!renderer.run({ type: 'collapse', id: 'A', orientation }).ok) throw Error('collapse')
          const bar = renderer.root.querySelector('[data-id=A] .sd-notch')
          if (bar.dataset.side !== (orientation === 'horizontal' ? 'top' : 'left'))
            throw Error('position')
          renderer.setAppearance({ cornerStyle, sizes: { radius: 36, interactiveMinimum: 64 } })
          const frame = bar.closest('.sd-frame') ?? renderer.root.querySelector('[data-id=A] .sd-frame')
          if (
            getComputedStyle(frame).borderRadius !== '36px' ||
            Math.min(frame.offsetWidth, frame.offsetHeight) !== 72
          )
            throw Error('strip radius')
          if (!renderer.run({ type: 'restore', id: 'A' }).ok) throw Error('restore')
          if (getComputedStyle(frame).borderRadius !== '36px') throw Error('restore radius')
        }
        results.push(cornerStyle)
      }
    return results
  })
  assert.equal(results.length, 6)
  console.log(
    'F30–32 F34 orientation, long titles and fixed radius across live changes, 2 themes × 3 styles',
  )
  for (const vertical of [false, true]) {
    const { x, y } = await p.evaluate((vertical) => {
      use({ layout: 'Grid', width: 840, height: 650 })
      for (const id of ['A', vertical ? 'C' : 'B'])
        if (
          !core.execute({ type: 'collapse', id, orientation: vertical ? 'vertical' : 'horizontal' }).ok
        )
          throw Error('fold')
      const r = document.querySelector('[data-id=A]').getBoundingClientRect()
      return { x: r.right, y: r.bottom }
    }, vertical)
    // A new fixture receives an initial ResizeObserver refresh. Enter the
    // edge after that paint so the refresh cannot clear an already tested hover.
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    await p.mouse.move(120, 120)
    const hit = (dx, dy) =>
      p.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('.sd-edge')?.dataset.edge,
        [x + dx, y + dy],
      )
    const w = vertical ? 'bottom' : 'right',
      h = vertical ? 'right' : 'bottom'
    assert.equal(await hit(-2, -6), 'right')
    assert.equal(await hit(-6, -2), 'bottom')
    const tie = await hit(-4, -4)
    assert.ok(['right', 'bottom'].includes(tie))
    assert.equal(await hit(-4, -4), tie)
    assert.equal(await hit(vertical ? -34 : -2, vertical ? -2 : -34), w)
    assert.equal(await hit(vertical ? -2 : -34, vertical ? -34 : -2), h)
    const before = await p.evaluate(() => core.serialize())
    await p.mouse.move(x - (vertical ? 34 : 2), y - (vertical ? 2 : 34))
    assert.equal(await p.locator('.sd-line').getAttribute('data-axis'), vertical ? 'y' : 'x')
    await p.mouse.down()
    await p.mouse.move(x + (vertical ? 50 : 28), y + (vertical ? 28 : 50), { steps: 5 })
    assert.equal(await p.locator('.sd-line').getAttribute('data-axis'), vertical ? 'y' : 'x')
    await p.keyboard.press('Escape')
    await p.mouse.up()
    assert.equal(await p.evaluate(() => core.serialize()), before)
  }
  await p.evaluate(() => {
    use({
      layout: 'Grid',
      options: {
        locale: 'en',
        canCommand: (k) => k !== 'positions' && k !== 'replaceContentReference' && k !== 'pin',
      },
    })
    renderer.run({ type: 'restore', id: 'A' })
  })
  assert.equal(await p.locator('.sd-hint').innerText(), 'Dock already expanded')
  await p.locator('[data-id=A] [data-action=menu]').click()
  assert.ok(await p.locator('.sd-editors [data-action=selector]').isDisabled())
  assert.equal(await p.locator('.sd-positions button:enabled').count(), 0)
  assert.deepEqual(errors, [])
  console.log('F39 folded edges on both axes, bisectors, hover, capture and rollback')
} finally {
  await browser.close()
}
