import assert from 'node:assert/strict'

export async function activity(p, use, shot) {
  await use({ layout: 'Columns', width: 980, height: 620 })
  const id = () => p.evaluate(() => renderer.activeId)
  const panel = (k) => p.locator('.sd-area[data-id=' + k + ']')
  await p.evaluate(() => {
    window.log = []
    renderer.root.addEventListener('sd:active', (e) => log.push(e.detail.id))
  })
  await p.mouse.move(1100, 660)
  assert.equal(await id(), null)
  await p.mouse.move(120, 168)
  assert.equal(await id(), 'A')
  const field = panel('A').locator('textarea')
  await field.fill('A')
  await p.mouse.move(680, 300)
  assert.equal(await id(), 'B')
  await p.keyboard.type('B')
  assert.equal(await field.inputValue(), 'AB')
  assert.equal(await field.evaluate((f) => document.activeElement === f), true)
  await p.mouse.move(115, 210)
  await p.evaluate(() => {
    window.unlock = renderer.lockActive()
  })
  await p.mouse.move(800, 250)
  assert.equal(await id(), 'A')
  await p.keyboard.type('C')
  assert.equal(await field.inputValue(), 'ABC')
  await shot('locked')
  await p.evaluate(() => {
    unlock()
    unlock()
  })
  assert.equal(await id(), 'B')
  await panel('B').locator('[data-action=menu]').click()
  await p.mouse.move(100, 350)
  assert.equal(await id(), 'B')
  await p.locator('.sd-style [data-state=expanded] [data-side=bottom]').first().click()
  await p.keyboard.press('Escape')
  assert.equal(await panel('B').locator('.sd-notch').getAttribute('data-side'), 'bottom')
  assert.equal(await panel('A').locator('.sd-notch').getAttribute('data-side'), 'top')
  await p.mouse.move(978, 210)
  await p.mouse.move(1100, 610)
  assert.equal(await id(), null)
  assert.ok(await p.evaluate(() => log.includes('A') && log.includes('B') && log.includes(null)))
  await use({ layout: 'Columns', nested: true, width: 980, height: 620 })
  await p.mouse.move(150, 200)
  assert.equal(await id(), null)
  assert.equal(await p.locator('.sd-area[data-active=true]').count(), 1)
  assert.equal(await p.locator('.sd-nest .sd-area[data-active=true]').count(), 1)
  await p.mouse.move(600, 240)
  assert.equal(await id(), 'B')
  assert.equal(await p.locator('.sd-area[data-active=true]').count(), 1)
  await p.mouse.move(487, 220)
  assert.equal(await id(), 'A')
  console.log('A07 pointer, nested, popup owner, lock, native editing and leave')
}

export async function tips(p, use, begin, shot) {
  for (const theme of ['dark', 'light']) {
    await use({ layout: 'Columns', width: 1100, height: 700, options: { theme } })
    const a = p.locator('[data-id=A]'),
      b = p.locator('[data-id=B]')
    assert.equal(await a.getAttribute('data-corner-style'), 'external')
    assert.equal((await a.locator('.sd-corner').first().boundingBox()).width, 15)
    await b.locator('[data-action=menu]').click()
    const form = p.locator('.sd-style')
    assert.equal(await form.locator('[name=cornerStyle],[name=cornerColor],[name=radius]').count(), 0)
    await p.keyboard.press('Escape')
    await p.mouse.move(1200, 710)
    let reference
    for (const cornerStyle of ['integrated', 'double-stroke']) {
      await p.evaluate(
        (cornerStyle) =>
          renderer.setAppearance({
            cornerStyle,
            cornerColor: [215, 112, 40, 0.8],
            sizes: { radius: 18, corner: 18, cornerHit: 14 },
          }),
        cornerStyle,
      )
      assert.equal(await a.locator('.sd-corner').count(), 4)
      assert.equal(await b.locator('.sd-corner').count(), 4)
      await shot(cornerStyle + '-' + theme)
      const geometry = await b.evaluate((dock) => ({
        clip: getComputedStyle(dock.querySelector('.sd-content')).clipPath,
        hits: [...dock.querySelectorAll('.sd-corner')].map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          for (let dx = 0; dx < width; dx++)
            for (let dy = 0; dy < height; dy++)
              if (document.elementFromPoint(x + dx + 0.5, y + dy + 0.5) !== node)
                throw Error('Unreachable corner pixel')
          return [node.dataset.corner, x, y, width, height]
        }),
      }))
      if (cornerStyle === 'integrated') reference = geometry
      else assert.deepEqual(geometry, reference)
      for (const corner of ['tl', 'tr', 'bl', 'br']) {
        await p.mouse.move(1200, 710)
        const style = await b.locator('.sd-frame').evaluate((n) => {
          const css = getComputedStyle(n)
          return [
            css.backgroundImage,
            css.getPropertyValue('--sd-diagonal'),
            css.borderRadius,
            css.overflow,
          ]
        })
        if (cornerStyle === 'double-stroke')
          assert.equal(style[0].split('rgba(215, 112, 40, 0.8)').length - 1, 16)
        assert.equal(style[0].split('linear-gradient').length, 5)
        assert.ok(style[0].includes('rgba(215, 112, 40, 0.8)'))
        assert.deepEqual(style.slice(1), ['36px', '18px', 'hidden'])
        const h = b.locator('[data-corner=' + corner + ']')
        const r = await h.boundingBox()
        assert.equal(r.width, 14)
        await begin(h, [r.x + (corner[1] === 'l' ? 255 : -255), r.y + (corner[0] === 't' ? 48 : -48)])
        assert.equal(await p.locator('.sd-preview[data-operation=split]').count(), 1)
        await p.keyboard.press('Escape')
        await p.mouse.up()
      }
    }
    await p.mouse.move(1200, 710)
    await p.evaluate(() =>
      renderer.setAppearance({
        cornerStyle: 'integrated',
        cornerColor: [40, 80, 120, 1],
        sizes: { corner: 4, radius: 18, cornerHit: 24 },
      }),
    )
    assert.equal((await a.locator('.sd-corner').first().boundingBox()).width, 24)
    assert.equal((await b.locator('.sd-corner').first().boundingBox()).width, 24)
    assert.equal(
      await a
        .locator('.sd-corner')
        .first()
        .evaluate((n) =>
          getComputedStyle(n.parentNode.querySelector('.sd-frame')).backgroundImage.includes(
            'rgb(40, 80, 120)',
          ),
        ),
      true,
    )
    assert.equal(
      await b
        .locator('.sd-corner')
        .first()
        .evaluate((n) =>
          getComputedStyle(n.parentNode.querySelector('.sd-frame')).backgroundImage.includes(
            'rgb(40, 80, 120)',
          ),
        ),
      true,
    )
    await p.evaluate(() =>
      renderer.setAppearance({
        cornerStyle: 'external',
        sizes: { radius: 60, cornerRadius: 6, cornerGap: 3, cornerHit: 24, border: 4 },
      }),
    )
    await a.locator('textarea').hover()
    assert.equal(await b.locator('.sd-corner path').count(), 4)
    await shot('external-' + theme)
    await b.locator('[data-action=menu]').click()
    await form.locator('[data-action=resetControl]').click()
    assert.equal((await b.locator('.sd-corner').first().boundingBox()).width, 24)
    assert.equal(await b.locator('.sd-corner').count(), 4)
  }
  console.log(
    'A08 A09 window inheritance and reset, 16 real gestures on integrated and double-stroke tips',
  )
}

export async function pointerAPI(p) {
  await p.evaluate(() => {
    window.nativeLog = []
    use({
      layout: 'Columns',
      width: 980,
      height: 620,
      options: {
        pointerAdapter: {
          confine(id, r, doc) {
            nativeLog.push([id, r.width, doc === document])
            return { update: (r) => nativeLog.push(r.width), release: () => nativeLog.push('release') }
          },
        },
      },
    })
  })
  await p.mouse.move(140, 180)
  await p.evaluate(() => {
    window.endTool = new AbortController()
    window.constraint = renderer.constrainPointer({ signal: endTool.signal })
    window.lastPoint = null
    document.addEventListener(
      'pointermove',
      (e) => {
        lastPoint = constraint.point(e)
      },
      { signal: endTool.signal },
    )
  })
  await p.mouse.move(760, 740)
  assert.deepEqual(await p.evaluate(() => [renderer.activeId, lastPoint, nativeLog]), [
    null,
    { x: 489, y: 619, clientX: 489, clientY: 619 },
    [],
  ])
  await p.mouse.move(758, 270)
  assert.equal(await p.evaluate(() => renderer.activeId), 'B')
  await p.evaluate(() => {
    endTool.abort()
    window.operation = new AbortController()
    renderer.lockActive(operation.signal)
    window.guard = renderer.constrainPointer({ physical: true, signal: operation.signal })
    core.execute({ type: 'resize', id: 'B', side: 'left', at: 400 })
  })
  await p.mouse.move(45, 88)
  assert.deepEqual(
    await p.evaluate(() => [renderer.activeId, guard.point({ clientX: 45, clientY: 88 }), nativeLog]),
    ['B', { x: 0, y: 88, clientX: 400, clientY: 88 }, [['B', 490, true], 580]],
  )
  await p.evaluate(() => {
    operation.abort()
    guard.release()
  })
  assert.deepEqual(
    await p.evaluate(() => [renderer.activeId, nativeLog.at(-1), document.pointerLockElement]),
    ['A', 'release', null],
  )
  await assert.rejects(p.evaluate(() => guard.point({ clientX: 0, clientY: 0 })))
  console.log('A07 free cursor, clamp, explicit host adapter, resize, signal cancellation')
}
