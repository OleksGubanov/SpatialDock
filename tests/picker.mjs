import assert from 'node:assert/strict'
export async function picker(p, panel, action, shot) {
  const trigger = action(panel('A'), 'selector')
  const list = p.locator('.sd-popup')
  await trigger.click()
  const sections = list.locator('.sd-section')
  const geometry = () =>
    sections.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()))
  const [general, more, wide, tools] = await geometry()
  assert.equal(general.x, more.x)
  assert.ok(more.y >= general.bottom && wide.width > general.width * 1.45 && tools.x > wide.right)
  assert.equal(wide.y, general.y)
  assert.equal(wide.bottom, more.bottom)
  assert.ok(await list.locator('[data-content=timeline]').isVisible())
  await shot('picker-light')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('ArrowRight')
  assert.equal(
    await p.evaluate(() => document.activeElement.closest('section').dataset.category),
    'Расширенные представления',
  )
  await list.locator('input').fill('библио')
  assert.equal(await list.locator('.sd-entry').count(), 1)
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  assert.equal(await trigger.getAttribute('title'), 'Библиотека материалов проекта')
  await trigger.click()
  await list.locator('[data-content=flags]').click({ button: 'right' })
  assert.equal(await panel('A').locator('[data-content=flags]').count(), 1)
  assert.equal(await panel('B').locator('[data-content=flags]').count(), 0)
  await p.reload()
  await panel('A').locator('[data-content=flags]').click()
  assert.equal(await trigger.getAttribute('title'), 'Отметки')
  await trigger.click()
  await p.setViewportSize({ width: 368, height: 530 })
  await p.waitForFunction(
    () => new Set([...document.querySelectorAll('.sd-section')].map((n) => n.offsetLeft)).size === 1,
  )
  const box = await list.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 368 && box.y >= 0 && box.y + box.height <= 530)
  await shot('picker-narrow')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1280, height: 800 })
  console.log('A11 unequal columns, stacked sections, arrows, search, pin persistence, narrow viewport')
}
