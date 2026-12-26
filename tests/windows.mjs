import { build } from 'esbuild'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM, args: ['--disable-gpu'] } : {},
)
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.setContent('<main style="width:100%;height:690px"></main>')
  const { outputFiles } = await build({
    entryPoints: ['tests/consumer.js'],
    bundle: true,
    globalName: 'host',
    outdir: 'out',
    write: false,
  })
  for (const file of outputFiles)
    await (file.path.endsWith('css')
      ? page.addStyleTag({ content: file.text })
      : page.addScriptTag({ content: file.text }))
  await page.evaluate(() => {
    window.assert = (condition, message) => {
      if (!condition) throw Error(message)
    }
    window.main = document.querySelector('main')
    window.popup = window.open.bind(window)
    window.bypasses = 0
    window.open = () => {
      bypasses++
      throw Error('browser fallback')
    }
    window.log = []
    window.launch = (config = {}) => {
      window.app?.renderer.destroy()
      window.revocation = new AbortController()
      window.block = new Set()
      window.veto = false
      window.behavior = 'deny'
      window.requests = []
      window.releases = 0
      const resolver = {
        async resolve(req, signal) {
          requests.push(req)
          if (behavior === 'deny') return null
          if (behavior === 'error') throw Error('adapter failed')
          if (behavior === 'delay') return new Promise((resolve) => (window.finish = resolve))
          return window.ready(req)
        },
        release(result) {
          releases++
          result.container.ownerDocument.defaultView.close()
        },
      }
      window.ready = (req, patch = {}) => {
        const win = popup('', '_blank', 'width=550,height=450')
        for (const style of document.querySelectorAll('style'))
          win.document.head.append(win.document.importNode(style, true))
        const container = win.document.createElement('div')
        container.style.cssText = 'height:95vh;width:95vw'
        win.document.body.append(container)
        return {
          container,
          purpose: req.operation,
          requestId: req.requestId,
          ready: true,
          policySatisfied: true,
          monitorId: 'desk',
          continuous: true,
          revoked: revocation.signal,
          ...patch,
        }
      }
      window.app = host.start(main, host.grid(4, true), {
        openWindow: resolver,
        placement: { monitor: 'allowed', ids: ['desk'], strict: true },
        canCommand: (action) => !block.has(action),
        beforeRemove: () => !veto,
        onError: (msg) => log.push(msg),
        ...config,
      })
      window.r = app.renderer
      window.c = app.core
      window.orig = main.querySelector('[data-id="0"] textarea')
      orig.value = 'secret'
      window.json = c.serialize()
      window.unchanged = () =>
        assert(
          c.serialize() === json &&
            main.querySelector('[data-id="0"] textarea') === orig &&
            orig.value === 'secret',
          'Lost source',
        )
    }
    launch()
    block.add('copy')
    block.add('detach')
    block.add('newWindow')
    block.add('split')
  })
  await page.locator('[data-id="0"] [data-action=menu]').click()
  for (const key of ['copy', 'detach', 'newWindow', 'horizontal', 'vertical'])
    assert.ok(await page.locator('.sd-popup [data-action=' + key + ']').isDisabled())
  await page.keyboard.press('Escape')
  await page.evaluate(async () => {
    for (const op of ['copy', 'detach', 'newWindow'])
      assert(!(await r.requestWindow('0', op)).ok, 'blocked call')
    assert(!requests.length, 'resolver bypass')
    const split = { type: 'split', id: '0', newId: 'x', side: 'right' }
    assert(!r.run(split).ok && !c.execute(split).ok && !c.preview(split).ok, 'split bypass')
    block.clear()
    const raw = { type: 'detach', id: '0', replacement: 'z' }
    assert(!r.run(raw).ok && !c.execute(raw).ok, 'direct detach')
    for (const kind of ['deny', 'error']) {
      behavior = kind
      assert(!(await r.requestWindow('0', 'detach')).ok, kind)
      unchanged()
    }
    behavior = 'delay'
    window.waiting = r.requestWindow('0', 'detach')
    assert(!(await r.requestWindow('0', 'detach')).ok, 'duplicate')
    unchanged()
  })
  await page.keyboard.press('Escape')
  await page.evaluate(async () => {
    assert(!(await waiting).ok, 'escape')
    finish(ready(requests.at(-1)))
    await new Promise((r) => setTimeout(r, 15))
    assert(releases === 1, 'late cleanup')
    unchanged()
    const cancel = new AbortController()
    const pending = r.requestWindow('0', 'copy', cancel.signal)
    cancel.abort()
    assert(!(await pending).ok, 'signal')
    unchanged()
    for (const patch of [
      { ready: false },
      { purpose: 'copy' },
      { requestId: 'bad' },
      { policySatisfied: false },
      { monitorId: 'other' },
      { continuous: false },
      { revoked: undefined },
    ]) {
      const task = r.requestWindow('0', 'detach')
      finish(ready(requests.at(-1), patch))
      assert(!(await task).ok, 'unsafe grant ' + JSON.stringify(patch))
      unchanged()
    }
    const denied = r.requestWindow('0', 'detach')
    block.add('detach')
    finish(ready(requests.at(-1)))
    assert(!(await denied).ok, 'permission changed')
    block.clear()
    unchanged()
    veto = true
    behavior = 'allow'
    assert(!(await r.requestWindow('0', 'detach')).ok, 'veto')
    veto = false
    unchanged()
    behavior = 'delay'
    const changing = r.requestWindow('0', 'detach')
    c.execute({ type: 'replaceContentReference', id: '0', content: null })
    assert(!(await changing).ok, 'changed instance')
    c.execute({ type: 'undo' })
    unchanged()
    const replaced = r.requestWindow('0', 'detach')
    c.load(json)
    assert(!(await replaced).ok, 'workspace import')
    const closing = r.requestWindow('0', 'detach')
    c.execute({ type: 'close', id: '0', replacement: 'replacement' })
    assert(!(await closing).ok, 'closed')
    c.execute({ type: 'undo' })
    unchanged()
    const cancelled = r.requestWindow('0', 'newWindow')
    r.destroy()
    assert(!(await cancelled).ok, 'destroy')
    launch({ openWindow: undefined })
    assert(!(await r.requestWindow('0', 'copy')).ok, 'strict browser')
    assert(!bypasses, 'unexpected fallback')
    launch()
    orig.focus()
    orig.setSelectionRange(1, 4)
    window.canvas = orig.nextElementSibling
    canvas.onclick = () => (window.tapped = true)
    behavior = 'delay'
    window.waiting = r.requestWindow('0', 'detach')
    const req = requests.at(-1)
    assert(
      req.instanceId === orig.parentNode.dataset.instance &&
        req.source === window &&
        req.areaId === '0' &&
        req.bounds.width > 0,
      'identity',
    )
    assert(c.execute({ type: 'pin', id: '3', content: 'editor', pinned: true }).ok, 'concurrent pin')
    assert(c.execute({ type: 'resize', id: '0', side: 'right', at: 655 }).ok, 'concurrent resize')
    r.setTheme('light')
    assert(orig.isConnected && orig.ownerDocument === document, 'premature move')
    finish(ready(req))
    const out = await waiting
    assert(out.ok, out.reason)
    window.result = out
    assert(
      !c.layout.areas.some((a) => a.id === '0') && c.layout.areas.find((a) => a.id === '3').pins.length,
      'concurrent loss',
    )
    const d = out.window.document
    assert(
      orig.ownerDocument === d && canvas.ownerDocument === d && orig.value === 'secret',
      'editor identity',
    )
    assert(d.activeElement === orig && orig.selectionStart === 1 && orig.selectionEnd === 4, 'focus')
    canvas.click()
    assert(window.tapped, 'canvas event')
    assert(out.renderer.theme === 'light', 'initial theme')
    out.renderer.setTheme('dark')
    assert(r.theme === 'dark', 'shared theme')
    r.setAppearance({ sizes: { radius: 31 } })
    assert(out.renderer.root.style.getPropertyValue('--sd-dock-radius') === '31px', 'shared appearance')
    revocation.abort()
    assert(out.renderer.root.hidden && orig.isConnected, 'revocation destroyed editor')
    out.window.close()
    assert(!bypasses, 'unsafe fallback')
  })
  await page.waitForFunction(() => !result.renderer.root.isConnected)
  console.log(
    'W01 permissions, resolver, delayed move, denial, cancellation, monitor policy, revocation, editor identity',
  )
  await page.evaluate(async () => {
    result = null
    window.revocation = new AbortController()
    r.destroy()
    const changes = [],
      live = new Set(),
      commits = [],
      rollbacks = []
    let refuse = '',
      fail = '',
      calls = 0
    const meta = {
      id: 'editor',
      name: 'Editor',
      create({ doc, instanceId }) {
        const t = doc.createElement('textarea')
        t.dataset.instance = instanceId
        live.add(t)
        return t
      },
      prepareTransfer({ from, to, node, areaId, instanceId }) {
        assert(from === node.ownerDocument && instanceId === node.dataset.instance, 'prepare identity')
        if (refuse === areaId) return false
        return {
          commit() {
            assert(to === node.ownerDocument, 'commit document')
            commits.push(areaId)
            if (fail === areaId) throw Error('host failure')
          },
          rollback() {
            assert(node.ownerDocument === from, 'rollback document')
            rollbacks.push(areaId)
          },
        }
      },
      dispose(node) {
        assert(live.delete(node), 'twice')
      },
    }
    const config = {
      contents: [meta, { ...meta, id: 'cached' }],
      onRendererReplaced: (change) => changes.push(change),
      canCommand: (action) => !block.has(action),
    }
    const leaf = host.single(500, 400, 'deep')
    Object.assign(leaf.areas[0], { content: 'editor', pins: ['editor', 'cached'] })
    const inner = host.single(600, 450, 'middle')
    inner.areas[0].child = leaf
    const layout = host.single(800, 600, 'root')
    layout.areas[0].child = inner
    const app = host.start(main, layout, {
      ...config,
      openWindow: {
        resolve(req) {
          if (behavior === 'delay') return new Promise((resolve) => (window.finish = resolve))
          return ready(req)
        },
        release(answer) {
          calls++
          answer.container.ownerDocument.defaultView.close()
        },
      },
    })
    const { renderer: source, core } = app
    const nested = source.views.get('root').child
    const child = nested.views.get('middle').child
    const field = main.querySelector('textarea')
    field.value = 'root-secret'
    const select = (content) => child.run({ type: 'replaceContentReference', id: 'deep', content })
    select('cached')
    const cached = main.querySelector('textarea')
    cached.value = 'inactive'
    select('editor')
    assert(field === main.querySelector('textarea') && cached !== field, 'slot cache')
    const targetEl = document.createElement('section')
    targetEl.style.cssText = 'width:780px;height:600px'
    document.body.append(targetEl)
    const transfer = { id: 'root', targetId: 'target', side: 'right' }
    const other = (id = 'target', opt = {}) =>
      host.start(targetEl, host.single(800, 600, id), { ...config, ...opt }).renderer
    for (const [dest, code] of [
      [other('deep'), 'conflict'],
      [other('target', { contents: [] }), 'registry'],
      [
        other('target', { contents: [{ ...meta, create: () => document.createElement('div') }] }),
        'registry',
      ],
    ]) {
      const denied = source.transferTo(dest, transfer)
      assert(!denied.ok && denied.code === code && denied.areaId === 'deep', JSON.stringify(denied))
      dest.destroy()
    }
    assert(source.transferTo(child, transfer).code === 'cycle', 'cycle')
    const target = other()
    const edit = { type: 'control', id: 'target', patch: { align: 'center' } }
    target.run(edit)
    target.run({ ...edit, patch: { order: 'reverse' } })
    target.run({ type: 'undo' })
    core.execute({ type: 'control', id: 'root', patch: { align: 'end' } })
    const first = core.serialize(),
      second = target.core.serialize()
    const intact = () => {
      assert(
        core.serialize() === first &&
          target.core.serialize() === second &&
          core.canUndo &&
          target.core.canUndo &&
          target.core.canRedo,
        'rollback histories',
      )
      assert(
        field === main.querySelector('textarea') &&
          field.value === 'root-secret' &&
          live.size === 2 &&
          cached.ownerDocument === document,
        'rollback instances',
      )
    }
    block.add('attach')
    assert(!source.transferTo(target, transfer).ok, 'policy')
    block.clear()
    intact()
    refuse = 'deep'
    const denied = source.transferTo(target, transfer)
    assert(
      !denied.ok && denied.areaId === 'deep' && denied.instanceId === field.dataset.instance,
      'nested veto',
    )
    intact()
    refuse = ''
    behavior = 'allow'
    fail = 'deep'
    const failed = await source.requestWindow('root', 'detach')
    assert(
      !failed.ok && failed.reason === 'host failure' && calls === 1 && rollbacks.length === 2,
      'commit failure ' + JSON.stringify(failed),
    )
    intact()
    fail = ''
    behavior = 'delay'
    const pending = source.requestWindow('root', 'detach')
    select('cached')
    assert(!(await pending).ok, 'deep editor change must cancel')
    select('editor')
    behavior = 'allow'
    field.focus()
    field.setSelectionRange(2, 5)
    const moved = await source.requestWindow('root', 'detach')
    assert(moved.ok, moved.reason)
    const dest = moved.renderer
    const doc = moved.window.document
    assert(
      !core.canUndo && !core.canRedo && !dest.core.canUndo && target.core.canUndo && target.core.canRedo,
      'history boundary',
    )
    assert(
      live.size === 2 &&
        field.ownerDocument === doc &&
        cached.ownerDocument === doc &&
        doc.activeElement === field &&
        field.selectionStart === 2,
      'nested transfer',
    )
    assert(
      changes.length === 2 &&
        changes.every((c) => !c.previous.root.isConnected && c.renderer.root.ownerDocument === doc),
      'shell events',
    )
    const deep = changes[1].renderer
    assert(
      deep.core.layout.areas[0].pins.length === 2 && dest.core.layout.areas[0].control.align === 'end',
      'settings',
    )
    let resized = 0
    deep.root.addEventListener('sd:resize', () => resized++)
    dest.setTheme('light')
    assert(deep.theme === 'light' && source.theme === 'light', 'theme')
    deep.run({ type: 'replaceContentReference', id: 'deep', content: 'cached' })
    assert(doc.querySelector('textarea') === cached && cached.value === 'inactive', 'cached transfer')
    deep.run({ type: 'undo' })
    assert(doc.querySelector('textarea') === field, 'nested undo')
    const menu = doc.querySelector('[data-id=deep] [data-action=menu]')
    menu.click()
    assert(doc.querySelector('.sd-popup') && !document.querySelector('.sd-popup'), 'new document events')
    doc.dispatchEvent(new moved.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    assert(!doc.querySelector('.sd-popup'), 'new document keyboard')
    await new Promise((resolve) => {
      dest.root.style.width = '395px'
      setTimeout(resolve, 180)
    })
    assert(resized > 0, 'new document resize')
    const back = dest.transferTo(source, {
      ...transfer,
      targetId: core.layout.areas[0].id,
      replace: true,
    })
    assert(back.ok, back.reason)
    assert(
      field === main.querySelector('textarea') &&
        field.value === 'root-secret' &&
        changes.length === 4 &&
        live.size === 2,
      'return',
    )
    assert(!dest.core.canUndo && !core.canUndo && target.core.canUndo, 'return history')
    assert(!moved.window.closed, 'host owns close')
    moved.window.close()
    const newDeep = changes.at(-1).renderer
    const before = core.serialize()
    let simultaneous = false
    const off = newDeep.core.subscribe(
      () =>
        (simultaneous =
          target.core.layout.areas.some((a) => a.id === 'deep') && core.serialize() !== before),
    )
    const extraction = newDeep.transferTo(target, { ...transfer, id: 'deep' })
    assert(extraction.ok, extraction.reason)
    assert(
      simultaneous &&
        !target.core.canUndo &&
        !target.core.canRedo &&
        !newDeep.core.canUndo &&
        !core.canUndo,
      'atomic ancestor',
    )
    off()
    source.destroy()
    assert(field.isConnected && live.size === 2, 'source cleanup')
    target.destroy()
    assert(!live.size, 'editor leak')
    targetEl.remove()
  })
  console.log(
    'W02 recursive transfer, active and cached editors, veto, hook rollback, conflicts, history, manual return',
  )

  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
