import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { mkdir, readFile, writeFile, readdir, copyFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import sharp from 'sharp'

await mkdir('dist', { recursive: true })
const hash = createHash('sha256')
async function emit(name, content) {
  hash.update(content)
  const compressed = /\.(js|css)$/.test(name)
  const data = compressed ? gzipSync(content, { level: 9 }) : content
  await writeFile(`dist/${name}${compressed ? '.gz' : ''}`, data)
  console.log(`${name}: ${(data.length / 1024).toFixed(1)} KiB`)
}
for (const file of ['index.html', 'mark.svg', 'lake.webp', 'app.webmanifest']) {
  await emit(file, await readFile(`web/${file}`))
}
for (const size of [192, 512]) {
  const png = await sharp('web/mark.svg', { density: 288 }).resize(size).png().toBuffer()
  await emit(`icon-${size}.png`, png)
}
async function notices(inputs) {
  const parts = new Map()
  const packages = new Set()
  for (const file of Object.keys(inputs)) {
    if (!file.includes('node_modules/')) continue
    let dir = dirname(file)
    while (dir !== dirname(dir) && dir !== '.') {
      if (packages.has(dir)) break
      const entries = await readdir(dir)
      const license = entries.find(n => /^licen[cs]e(\..*)?$/i.test(n))
      if (license && entries.includes('package.json')) {
        packages.add(dir)
        const meta = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
        const text = await readFile(join(dir, license), 'utf8')
        if (!parts.has(text)) parts.set(text, [])
        parts.get(text).push(meta.name)
        break
      }
      dir = dirname(dir)
    }
  }
  return Buffer.from([...parts].map(([text, names]) => names.join(', ') + '\n\n' + text).join('\n\n'))
}
for (const name of ['app.js', 'app.css', 'sw.js']) {
  const result = await build({
    entryPoints: [`web/${name}`], bundle: true, minify: true, target: ['chrome105', 'firefox112', 'safari16'],
    format: 'esm', write: false, legalComments: 'inline', metafile: true,
    define: name === 'sw.js' ? { BUILD_ID: JSON.stringify(hash.copy().digest('hex').slice(0, 12)) } : {},
  })
  await emit(name, result.outputFiles[0].contents)
  if (name === 'app.js') await emit('notices.txt', await notices(result.metafile.inputs))
}
const ext = 'out/extension'
await mkdir(ext, { recursive: true })
for (const name of ['manifest.json', 'popup.html', 'popup.css']) await copyFile('extension/' + name, join(ext, name))
await copyFile('node_modules/lucide/LICENSE', join(ext, 'notices.txt'))
for (const size of [16, 48, 128]) await sharp('web/mark.svg').resize(size).png().toFile(`${ext}/icon-${size}.png`)
await build({ entryPoints: ['extension/popup.js'], bundle: true, minify: true, target: 'chrome105', outfile: `${ext}/popup.js` })
