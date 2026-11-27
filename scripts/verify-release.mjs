import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = fileURLToPath(new URL('..', import.meta.url))
const manifest = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'))

for (const file of manifest.files) {
  const path = join(project, file)
  if (/\.[cm]?js$/.test(file)) {
    const check = spawnSync(process.execPath, ['--check', path], { stdio: 'inherit' })
    if (check.error) throw check.error
    if (check.status !== 0) throw new Error(`语法检查失败（${file}）`)
  } else {
    await access(path)
  }
}

console.log(`已检查 DSH Meeting Anywhere ${manifest.version} 的发布文件。`)
