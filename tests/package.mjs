import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'sd-consumer-'))
try {
  const [pkg] = JSON.parse(
    execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dir]),
  )
  assert.ok(
    pkg.files.every((f) => f.path.startsWith('dist/') || ['package.json', 'README.md'].includes(f.path)),
  )
  writeFileSync(join(dir, 'package.json'), '{"type":"module","private":true}')
  execFileSync(
    'npm',
    ['install', '--offline', '--no-audit', '--ignore-scripts', '--no-fund', join(dir, pkg.filename)],
    { cwd: dir },
  )
  for (const file of ['consumer.js', 'profile-grid.mjs']) copyFileSync('tests/' + file, join(dir, file))
  writeFileSync(
    join(dir, 'typed.ts'),
    `import { DockCore, single, type Layout } from 'spatialdock/core'
import { DockRenderer, type Options, type Content, type ContentGeometry } from 'spatialdock/renderer'
import { type Appearance } from 'spatialdock/themes'
import 'spatialdock/themes/base.css'
const editor:Content={id:'edit',name:'Text',fullArea:true,create({doc}){return doc.createElement('textarea')}}
const layout:Layout=single()
const appearance:Appearance={cornerStyle:'double-stroke',sizes:{radius:32,interactiveMinimum:40,notchRadius:8,notchAngle:20}}
const options:Options={appearance, contents:[editor],resizeModifier:'Shift',segmentModifier:'Alt', snapThreshold:7,collapseSnapThreshold:20,
  doubleClickBoundary:({id,side,along})=>console.log(id,side,along),
  openWindow:{async resolve(req,signal){ if(signal.aborted)return null; return {ready:true,requestId:req.requestId,purpose:req.operation,container:document.body}},release(){}},
  onRendererReplaced({renderer}){renderer.setShowResizeHint(true)}}
const core=new DockCore(layout)
core.preview({type:'collapse',id:'A',orientation:'vertical',preferredSide:'left'})
core.preview({type:'positions',id:'A',positions:{collapsed:{side:'bottom',align:'center'}}})
core.preview({type:'equalize',id:'A',side:'right',group:true})
core.preview({type:'resize',id:'A',side:'right',at:550,along:150,scope:'segment'})
core.execute({type:'configure',id:'A',rules:{lock:'height',minWidth:240,capabilities:{close:false}}})
const renderer=new DockRenderer(document.body,core,options)
renderer.setLocale('en')
renderer.setControllerStyle({order:'reverse',display:'text'})
renderer.setControllerPositions({expanded:{side:'top',align:'center'},expandedAlternate:{side:'right',align:'end'}})
renderer.setSegmentModifier('Control')
renderer.setSnapThreshold(0)
renderer.setCollapseSnapThreshold(12)
const snapshot:ContentGeometry|null=renderer.getContentGeometry('A')
snapshot?.availableRegions.map(r=>r.right-r.left)
renderer.destroy()`,
  )
  execFileSync(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--strict',
      '--noEmit',
      '--module',
      'NodeNext',
      '--target',
      'ES2022',
      join(dir, 'typed.ts'),
    ],
    { stdio: 'inherit' },
  )
  const bundle = await build({
    absWorkingDir: dir,
    entryPoints: ['consumer.js'],
    bundle: true,
    globalName: 'host',
    outdir: 'out',
    write: false,
  })
  assert.equal(bundle.outputFiles.length, 2)
  assert.equal(
    JSON.parse(readFileSync(join(dir, 'node_modules/spatialdock/package.json'))).dependencies,
    undefined,
  )
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import {single} from 'spatialdock/core'; import 'spatialdock/renderer'; import 'spatialdock/themes'; single()",
    ],
    { cwd: dir },
  )
  console.log('API01 clean offline install / ESM / TypeScript / JS + CSS', pkg.filename, pkg.size)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
