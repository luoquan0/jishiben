import { zipSync } from 'fflate'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'

const output = 'out/release'
await mkdir(output, { recursive: true })
const checksums = []
async function put(name, bytes) {
  await writeFile(`${output}/${name}`, bytes)
  checksums.push(`${createHash('sha256').update(bytes).digest('hex')}  ${name}`)
  console.log(`${name}: ${bytes.length} bytes`)
}
for (const [os, arch] of [['windows', 'amd64'], ['linux', 'amd64'], ['linux', 'arm64']]) {
  const windows = os === 'windows'
  const name = `shiye-${os}-${arch}${windows ? '.exe' : ''}`
  execFileSync('go', ['build', '-trimpath', '-buildvcs=false', '-ldflags=-s -w', '-o', `out/${name}`, '.'], {
    env: { ...process.env, GOOS: os, GOARCH: arch, CGO_ENABLED: '0' }, stdio: 'inherit',
  })
  await put(name, await readFile(`out/${name}`))
}
const extension = {}
for (const file of await readdir('out/extension')) {
  extension[file] = await readFile(`out/extension/${file}`)
}
await put('shiye-extension.zip', zipSync(extension))
await writeFile(`${output}/SHA256SUMS.txt`, checksums.join('\n') + '\n')
