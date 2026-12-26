/** Builds the extension into dist/, ready to be loaded unpacked; with --zip, packs it too. */
import { $ } from 'bun'
import { cp, rm } from 'node:fs/promises'
import { join } from 'node:path'

const here = import.meta.dir
const out = join(here, 'dist')

await rm(out, { recursive: true, force: true })
await cp(join(here, 'static'), out, { recursive: true })
await cp(join(here, '..', 'LICENSE'), join(out, 'LICENSE.txt'))
await cp(join(here, 'node_modules', 'preact', 'LICENSE'), join(out, 'LICENSE-preact.txt'))

const result = await Bun.build({
  entrypoints: ['worker', 'home', 'sidepanel'].map((name) => join(here, 'src', `${name}.ts`)),
  outdir: out,
  target: 'browser',
  format: 'esm',
  // Left readable: whoever reviews or loads it can see what it does.
  minify: { syntax: true },
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: '// Synora, (C) 2026 OS3 Infotech. GNU AGPL 3.0 or later, see LICENSE.txt. Source: https://github.com/OS3Infotech/Synora',
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}

const { version } = await Bun.file(join(out, 'manifest.json')).json()
for (const file of result.outputs) console.log(`${file.path.slice(here.length + 1)}  ${(file.size / 1024).toFixed(1)} KB`)

if (process.argv.includes('--zip')) {
  const zip = join(here, `synora-extension-${version}.zip`)
  await rm(zip, { force: true })
  await $`zip -qr ${zip} .`.cwd(out)
  console.log(zip)
}
