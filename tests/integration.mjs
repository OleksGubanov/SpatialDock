import { chromium } from 'playwright'
import { build } from 'esbuild'

import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  await mkdir('artifacts', { recursive: true })
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(4500)
  const bundle = await build({
    entryPoints: ['tests/consumer.js'],
    bundle: true,
    outdir: 'out',
    globalName: 'host',
    write: false,
  })
  await page.setContent(
    '<body style="margin:0"><main style="height:610px"></main><aside style="height:185px"></aside></body>',
  )
  for (const f of bundle.outputFiles)
    await (f.path.endsWith('.css')
      ? page.addStyleTag({ content: f.text })
      : page.addScriptTag({ content: f.text }))
  for (const dpr of [1, 2]) {
    const c = await browser.newContext({ deviceScaleFactor: dpr, viewport: { width: 960, height: 660 } })
    const demo = await c.newPage()
    demo.on('pageerror', (e) => errors.push(e.message))
    for (const file of bundle.outputFiles)
      await (file.path.endsWith('.css')
        ? demo.addStyleTag({ content: file.text })
        : demo.addScriptTag({ content: file.text }))
    await demo.evaluate(() => {
      const layout = host.single(900, 600)
      layout.areas[0].content = 'bad'
      const messages = []
      const { core, renderer } = host.start(document.body, layout, {
        contents: [
          {
            id: 'bad',
            name: 'bad',
            create() {
              throw Error('failure')
            },
          },
        ],
        onError: (msg) => messages.push(msg),
      })
      const root = renderer.root
      document.body.style.cssText = 'margin:0;width:900px;height:600px'
      renderer.refresh()
      core.execute({ type: 'replaceContentReference', id: 'A', content: 'missing' })
      renderer.refresh()
      if (
        messages.length !== 2 ||
        !root.querySelector('.sd-unavailable') ||
        core.layout.areas[0].content !== 'missing'
      )
        throw Error('placeholder')
      for (const theme of ['light', 'dark'])
        for (const cornerStyle of ['external', 'integrated', 'double-stroke']) {
          renderer.setTheme(theme)
          for (const [radius, border, cornerGap, cornerRadius] of [
            [0, 0, 0, 0],
            [1, 1, 0, 0],
            [56, 4, 2, 200],
            [100, 64, 256, 0],
            [512, 12, 0, 3],
          ]) {
            renderer.setAppearance({ cornerStyle, sizes: { radius, border, cornerGap, cornerRadius } })
            const corners = [...root.querySelectorAll('.sd-corner')]
            if (corners.length !== 4 || corners.some((n) => n.offsetWidth !== 15))
              throw Error('hit size')
            const frame = root.querySelector('.sd-frame')
            const style = getComputedStyle(frame)
            const r = parseFloat(style.borderRadius)
            if (r !== radius || frame.offsetWidth < 2 * r || frame.offsetHeight < 2 * r)
              throw Error('radius')
            if (cornerStyle === 'external') {
              const shown = (2 - Math.SQRT2) * r - Math.SQRT2 * cornerGap >= 1
              if (corners.some((n) => !!n.querySelector('path') !== shown)) throw Error('external')
            } else if (
              (style.backgroundImage.match(/linear-gradient/g) || []).length !== 4 ||
              getComputedStyle(root.querySelector('.sd-content')).clipPath === 'none'
            )
              throw Error('integrated')
          }
        }
      document.body.style.cssText = 'margin:0;width:160px;height:82px'
      renderer.setAppearance({
        sizes: {
          gutter: 128,
          cornerHit: 128,
          edgeHit: 128,
          radius: 512,
          notchDepth: 256,
          border: 64,
          iconSize: 96,
        },
      })
      if (root.scrollWidth <= root.clientWidth || root.scrollHeight <= root.clientHeight)
        throw Error('unreachable controls')
      for (const button of root.querySelectorAll('.sd-controls button')) {
        const box = button.getBoundingClientRect(),
          outer = button.closest('.sd-area').getBoundingClientRect()
        if (
          box.right > outer.right ||
          box.left < outer.left ||
          box.top < outer.top ||
          box.bottom > outer.bottom
        )
          throw Error('out of bounds')
      }
      document.body.style.width = '1700px'
      renderer.refresh()
      if (root.style.getPropertyValue('--sd-dock-radius') !== '512px') throw Error('lost request')
      renderer.destroy()
    })
    await c.close()
  }
  console.log('S01 C01 API01 corner bounds and hidden handles at DPR 1/2, host errors')
  await page.evaluate(() => {
    window.events = []
    const main = document.querySelector('main')
    for (const type of ['mount', 'unmount', 'attach', 'detach', 'resize', 'mode'])
      main.addEventListener('sd:' + type, (e) => {
        const { id, width, height, host, preview } = e.detail
        if (type === 'resize' && (host.clientWidth !== width || host.clientHeight !== height))
          throw Error('Wrong client box')
        events.push([type, id, width, height, preview])
      })
    window.a = host.start(main)
    window.b = host.start(document.querySelector('aside'), host.single(), { theme: 'light' })
    window.input = main.querySelector('textarea')
    window.list = input.nextElementSibling.nextElementSibling
    window.canvas = input.nextElementSibling
    list.scrollTop = 245
    input.focus()
    input.value = 'Проверка 始'
    input.setSelectionRange(2, 5)
    window.state = () => [
      input === main.querySelector('textarea'),
      input.value,
      input.selectionStart,
      input.selectionEnd,
      list.scrollTop,
      canvas === main.querySelector('canvas'),
    ]
    window.run = (type, rest = {}) => {
      const result = a.renderer.run({ id: '0', type, ...rest })
      if (!result.ok) throw Error(result.reason)
    }
  })
  await page.evaluate(async () => {
    const plane = a.renderer.root.querySelector('.sd-plane')

    let pointerId
    plane.addEventListener('pointerdown', (e) => {
      pointerId = e.pointerId
    })
    const before = a.core.serialize()
    const dispatch = (el, type, clientX) =>
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId,
          clientX,
          clientY: 170,
          isPrimary: true,
          buttons: 1,
        }),
      )
    // Initiate synthetic high-rate samples only inside a real captured gesture.
    window.burst = (commit) => {
      const count = events.length
      for (let x = 626; x < 670; x++) dispatch(plane, 'pointermove', x)
      if (events.slice(count).filter(([t, id]) => t === 'resize' && id === '0').length > 1)
        throw Error('Unbatched burst')
      if (commit) dispatch(plane, 'pointerup', 691)
      else dispatch(plane, 'pointercancel', 670)
    }
    window.initial = before
  })
  for (const commit of [false, true]) {
    await page.mouse.move(618, 170)
    await page.mouse.down()
    await page.evaluate((commit) => burst(commit), commit)
    await page.mouse.up()
    await page.evaluate(() => new Promise(requestAnimationFrame))
    if (commit) {
      assert.equal(await page.evaluate(() => a.core.layout.areas[0].rect.right), 693)
      await page.evaluate(() => run('undo'))
    }
    assert.ok(await page.evaluate(() => a.core.serialize() === initial))
  }
  await page.evaluate(() => {
    window.burst = null
    input.focus()
  })
  const state = await page.evaluate(() => window.state())
  assert.deepEqual(state, [true, 'Проверка 始', 2, 5, 245, true])
  await page.waitForFunction(() => canvas.width === canvas.clientWidth * 2 && a.stats.paints >= 4)
  const edge = page.locator('main [data-id="0"] [data-edge=right]')
  const box = await edge.boundingBox()
  await edge.hover()
  await page.mouse.down()
  await page.mouse.move(box.x + 64, 150, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() =>
    events.some(([t, id, w, h, preview]) => preview && id === '0' && t === 'resize' && w > 620 && h),
  )
  assert.equal(
    await page.evaluate(() => events.filter(([t, id]) => t === 'resize' && id === '0').at(-1)[4]),
    false,
  )
  assert.ok(await page.evaluate(() => document.activeElement === input))
  await page.evaluate(() => {
    run('undo')
    run('pin', { content: 'editor', pinned: true })
    a.renderer.setTheme('light')
    a.renderer.setAppearance({ sizes: { radius: 24 } })
    run('maximize')
    run('exit')
    run('focus')
    run('exit')
    run('collapse')
    run('restore')
    run('undo')
    run('redo')
  })
  assert.deepEqual(await page.evaluate(() => state()), state)
  assert.equal(await page.evaluate(() => events.filter(([t]) => t === 'unmount').length), 0)
  await page.screenshot({ path: 'artifacts/consumer.png' })
  await page.evaluate(() => {
    a.renderer.setTheme('dark')
    if (b.renderer.theme !== 'light') throw Error('Theme crossed roots')
    run('close', { replacement: 'new' })
    run('undo')
    if (document.querySelector('textarea') !== input && !input.isConnected)
      throw Error('Disposed during undo')
    if (a.stats.created !== 4) throw Error('Recreated editor')
    window.unlockCount = 0
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || (e.ctrlKey && e.code === 'KeyZ')) unlockCount++
    })
    run('maximize')
    input.focus()
  })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  assert.deepEqual(await page.evaluate(() => [unlockCount, a.core.mode?.kind]), [2, 'maximize'])
  await page.evaluate(() => {
    run('exit')
    const events = ['wheel', 'contextmenu', 'dragover', 'compositionstart', 'compositionend', 'keydown']
    for (const type of events) {
      const event =
        type === 'keydown'
          ? new KeyboardEvent(type, {
              isComposing: true,
              key: 'Escape',
              bubbles: true,
              cancelable: true,
            })
          : new Event(type, { bubbles: true, cancelable: true })
      if (!canvas.dispatchEvent(event)) throw Error('Intercepted ' + type)
    }
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
    canvas.onpointermove = (e) => {
      if (e.buttons) canvas.dataset.captured = String(canvas.hasPointerCapture(e.pointerId))
    }
  })
  const editor = page.locator('main [data-id="0"] canvas')
  await editor.hover()
  await page.mouse.down()
  await page.mouse.move(890, 450, { steps: 5 })
  await page.mouse.up()
  assert.equal(await editor.getAttribute('data-captured'), 'true')
  assert.equal(await page.locator('.sd-preview').count(), 0)
  await page.evaluate(() => (document.querySelector('main').style.display = 'none'))
  await page.waitForFunction(() =>
    events.some(([t, id, w, h]) => t === 'resize' && id === '0' && !w && !h),
  )
  await page.evaluate(() => (document.querySelector('main').style.display = 'block'))
  await page.waitForFunction(() => canvas.clientWidth > 0 && canvas.width === canvas.clientWidth * 2)
  await page.evaluate(() => {
    a.renderer.destroy()
    a.renderer.destroy()
    b.renderer.destroy()
    if (a.stats.created !== a.stats.disposed) throw Error('dispose count')
    window.input = window.canvas = window.list = window.a = window.b = window.run = window.state = null
  })
  // Retention after real input is sampled separately from scripted mounts.
  const interactionTrees = []
  for (let i = 0; i <= 12; i++) {
    if (i) {
      await page.evaluate(() => {
        window.operation = host.start(document.querySelector('main'), host.grid(4, true))
        const canvas = document.querySelector('canvas')
        canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
      })
      await page
        .locator('textarea')
        .first()
        .fill('text ' + i)
      await page.locator('canvas').first().hover()
      await page.mouse.down()
      await page.mouse.move(950, 430)
      await page.mouse.up()
      await page.evaluate(() => {
        operation.renderer.destroy()
        window.operation = null
      })
    }
    if (i % 4 === 0) {
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      )
      // DOM.getDetachedDomNodes retains the nodes it reports for the life
      // of a CDP session. Each sampling session must be released.
      const inputSession = await page.context().newCDPSession(page)
      await inputSession.send('HeapProfiler.collectGarbage')
      interactionTrees.push(
        (await inputSession.send('DOM.getDetachedDomNodes')).detachedNodes.map(
          (x) => x.treeNode.nodeName,
        ),
      )
      await inputSession.detach()
    }
  }
  await page.goto('about:blank')
  await page.setContent('<main style="height:580px"></main>')
  for (const f of bundle.outputFiles)
    await (f.path.endsWith('.css')
      ? page.addStyleTag({ content: f.text })
      : page.addScriptTag({ content: f.text }))
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('HeapProfiler.enable')
  await cdp.send('Performance.enable')
  const snapshot = async () => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const { detachedNodes } = await cdp.send('DOM.getDetachedDomNodes')
    return {
      ...(await cdp.send('Memory.getDOMCounters')),
      detached: detachedNodes.length,
      trees: detachedNodes.map(
        (x) => x.treeNode.nodeName + ' ' + x.treeNode.attributes?.slice(0, 2).join('='),
      ),
      jsHeap: metrics.find((m) => m.name === 'JSHeapUsedSize').value,
    }
  }
  const loop = async (n) =>
    page.evaluate((n) => {
      const container = document.querySelector('main')
      const counts = { created: 0, disposed: 0 }
      for (let i = 0; i < n; i++) {
        const { renderer, core, stats } = host.start(container, host.grid(4, true))
        const ref = container.querySelector('textarea')
        for (const content of [null, 'editor'])
          if (!core.execute({ type: 'replaceContentReference', id: '0', content }).ok)
            throw Error('switch')
        if (ref !== container.querySelector('textarea')) throw Error('Cache miss')
        renderer.destroy()
        counts.created += stats.created
        counts.disposed += stats.disposed
      }
      return counts
    }, n)
  await loop(5)
  const samples = [await snapshot()]
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(await loop(25), { created: 100, disposed: 100 })
    samples.push(await snapshot())
  }
  await writeFile(
    'artifacts/memory.json',
    JSON.stringify({ chromium: browser.version(), interactionTrees, samples }, null, 2),
  )
  console.log('P03 100 cycles, 400/400 disposed, CDP after GC', samples)
  assert.ok(samples.at(-1).jsEventListeners <= samples[0].jsEventListeners + 5)
  assert.ok(samples.at(-1).nodes <= samples[0].nodes + 50)
  await page.route('http://example.test/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice(1)
    return /^(examples|dist)\/[a-zA-Z0-9/_-]+\.(js|css|html)$/.test(path)
      ? route.fulfill({ path })
      : route.abort()
  })
  await page.goto('http://example.test/examples/plain.html')
  await page.locator('textarea').fill('component')
  await page.locator('[data-action=menu]').click()
  await page.locator('[data-action=vertical]').click()
  assert.deepEqual(await page.locator('textarea').evaluateAll((els) => els.map((n) => n.value)), [
    'component',
    '',
  ])
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
