import { build } from 'esbuild'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
const css = []
for (const name of ['base', 'light', 'dark']) {
  const path = 'src/themes/' + name + '.css'
  await copyFile(path, 'dist/themes/' + name + '.css')
  css.push(await readFile(path, 'utf8'))
}
css.push(await readFile('demo/demo.css', 'utf8'))
const bundle = await build({
  entryPoints: ['demo/demo.js'],
  bundle: true,
  format: 'iife',
  write: false,
  target: 'es2022',
  minify: true,
})
const html = (await readFile('demo/index.html', 'utf8'))
  .replace('/*BUNDLE_CSS*/', () => css.join('\n'))
  .replace('/*BUNDLE_JS*/', () => bundle.outputFiles[0].text)
await mkdir('site', { recursive: true })
await writeFile('site/index.html', html)
