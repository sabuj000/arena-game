// preview: start the docs site's own dev server. The CLI adds nothing on top of it.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function preview(docs: string, port: string): Promise<number> {
  if (!/^\d+$/.test(port) || Number(port) > 65535) throw new Error(`"${port}" is not a valid port`)
  if (!existsSync(join(docs, 'package.json'))) throw new Error(`No package.json in ${docs}. Point --docs at the arena-docs folder.`)
  if (!existsSync(join(docs, 'node_modules'))) throw new Error(`Dependencies are not installed. Run: npm install (in ${docs})`)
  console.log(`Starting the docs site at http://localhost:${port} (Ctrl+C to stop)`)
  // Windows needs a shell to run npm. The port was checked above, so nothing unsafe reaches it.
  const child = spawn('npm', ['run', 'dev', '--', '--port', port], { cwd: docs, stdio: 'inherit', shell: process.platform === 'win32' })
  return new Promise((done, fail) => {
    child.on('error', fail)
    child.on('exit', (code) => done(code ?? 0))
  })
}
