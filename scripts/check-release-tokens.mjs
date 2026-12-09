import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TOKEN, resolveToken } from '../src/releases.mjs'

// Every release token in the docs must name a value in src/data/releases.json, and none may
// sit in frontmatter, which is read outside the remark plugin (titles, llms.txt, meta tags).
const root = 'src/content/docs'

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return walk(path)
    return /\.mdx?$/.test(entry.name) ? [path] : []
  })

let failures = 0
let count = 0
for (const file of walk(root)) {
  const source = readFileSync(file, 'utf8')
  const frontmatter = source.match(/^---\n[\s\S]*?\n---/)?.[0] ?? ''
  if (TOKEN.test(frontmatter)) {
    console.error(`${file}: release tokens are not expanded in frontmatter`)
    failures++
  }
  TOKEN.lastIndex = 0
  for (const match of source.matchAll(TOKEN)) {
    count++
    try {
      resolveToken(match[1], match[2])
    } catch (error) {
      const line = source.slice(0, match.index).split('\n').length
      console.error(`${file}:${line}: ${match[0]}: ${error.message}`)
      failures++
    }
  }
}

if (failures) {
  console.error(`\n${failures} release token problem(s).`)
  process.exit(1)
}
console.log(`${count} release tokens resolve against src/data/releases.json.`)
