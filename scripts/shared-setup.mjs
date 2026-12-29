import { createHash, randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'

// Only the digest goes to the server. Keep the one-use code outside the repository.
await mkdir('out', { recursive: true })
const code = randomBytes(20).toString('base64url')
const options = { flag: 'wx', mode: 0o600 }
await writeFile('out/shared-setup.txt', code, options)
await writeFile('out/shared.setup', createHash('sha256').update(code).digest('hex'), options)
