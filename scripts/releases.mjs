import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { PACKAGES, SCAFFOLD_TEMPLATES, RELEASES_FILE } from '../src/releases.mjs'

// Reads the latest release of every Seamless package from where it is published and
// writes src/data/releases.json, the one place the docs take current versions from.
//
//   node scripts/releases.mjs          compare releases.json with the registries; exit 1 on drift
//   node scripts/releases.mjs --write  rewrite releases.json from the registries
//
// It needs the network, so it is not part of `npm run lint`.
const write = process.argv.includes('--write')

const githubHeaders = { Accept: 'application/vnd.github+json', 'User-Agent': 'seamless-auth-docs' }
// Unauthenticated calls work but share a low hourly limit; CI passes its token.
if (process.env.GITHUB_TOKEN) githubHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`

async function getJson(url, headers = { 'User-Agent': 'seamless-auth-docs' }) {
  const res = await fetch(url, { headers })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.json()
}

async function getText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'seamless-auth-docs' } })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.text()
}

const raw = (repo, ref, path) => getText(`https://raw.githubusercontent.com/${repo}/${ref}/${path}`)

// Ranges on other Seamless packages, and every other peer range, from a package.json.
function ranges(pkg) {
  const deps = { ...pkg.dependencies, ...pkg.peerDependencies }
  const declares = Object.fromEntries(
    Object.entries(deps)
      .filter(([name]) => name.startsWith('@seamless-auth/'))
      .sort(([a], [b]) => a.localeCompare(b)),
  )
  const optional = pkg.peerDependenciesMeta ?? {}
  const peers = Object.fromEntries(
    Object.entries(pkg.peerDependencies ?? {})
      .filter(([name]) => !name.startsWith('@seamless-auth/'))
      .map(([name, range]) => [name, optional[name]?.optional ? `${range} (optional)` : range]),
  )
  return { declares, peers }
}

async function npmRelease(name) {
  const json = execFileSync(
    'npm',
    [
      'view',
      name,
      'version',
      'time',
      'dependencies',
      'peerDependencies',
      'peerDependenciesMeta',
      '--json',
    ],
    { encoding: 'utf8' },
  )
  const pkg = JSON.parse(json)
  return { version: pkg.version, date: pkg.time[pkg.version].slice(0, 10), ...ranges(pkg) }
}

async function githubRelease(repo, { packageJson = true } = {}) {
  const release = await getJson(
    `https://api.github.com/repos/${repo}/releases/latest`,
    githubHeaders,
  )
  const tag = String(release.tag_name)
  const out = { version: tag.replace(/^v/, ''), date: String(release.published_at).slice(0, 10) }
  if (!packageJson) return { ...out, declares: {}, peers: {} }
  return { ...out, ...ranges(JSON.parse(await raw(repo, tag, 'package.json'))) }
}

async function goRelease(module) {
  const latest = await getJson(`https://proxy.golang.org/${module}/@latest`)
  return {
    version: latest.Version.replace(/^v/, ''),
    date: latest.Time.slice(0, 10),
    declares: {},
    peers: {},
  }
}

async function pypiRelease(name) {
  const { info, urls } = await getJson(`https://pypi.org/pypi/${name}/json`)
  return {
    version: info.version,
    date: urls[0]?.upload_time?.slice(0, 10) ?? null,
    declares: {},
    peers: {},
  }
}

async function cratesRelease(name) {
  const { crate, versions } = await getJson(`https://crates.io/api/v1/crates/${name}`)
  const version = crate.max_stable_version
  const date = versions.find((v) => v.num === version)?.created_at?.slice(0, 10) ?? null
  return { version, date, declares: {}, peers: {} }
}

const sources = {
  npm: npmRelease,
  github: githubRelease,
  go: goRelease,
  pypi: pypiRelease,
  crates: cratesRelease,
}

async function readPackages() {
  const entries = await Promise.all(
    Object.entries(PACKAGES).map(async ([id, pkg]) => {
      const release = await sources[pkg.source](pkg.registryName, pkg.options)
      return [id, release]
    }),
  )
  return Object.fromEntries(entries)
}

// What `seamless init` scaffolds: the pins in the CLI's src/core/images.ts at its release
// tag, and the ranges each template declares at the templates ref the CLI pins.
async function readScaffold(cliVersion) {
  const images = await raw('fells-code/seamless-cli', `v${cliVersion}`, 'src/core/images.ts')
  const pin = (name) => {
    const match = images.match(new RegExp(`export const ${name} = "v?([^"]+)"`))
    if (!match) throw new Error(`seamless-cli v${cliVersion} src/core/images.ts has no ${name}`)
    return match[1]
  }
  const templatesRef = pin('SEAMLESS_TEMPLATES_REF')
  const templates = {}
  for (const [id, template] of Object.entries(SCAFFOLD_TEMPLATES)) {
    const text = await raw('fells-code/seamless-templates', `v${templatesRef}`, template.path)
    templates[id] = template.parse(text)
  }
  return {
    cli: cliVersion,
    api: pin('SEAMLESS_AUTH_API_VERSION'),
    dashboard: pin('SEAMLESS_AUTH_ADMIN_DASHBOARD_VERSION'),
    templates: templatesRef,
    templateRanges: templates,
  }
}

const packages = await readPackages()
const latest = { packages, scaffold: await readScaffold(packages.cli.version) }
const next = `${JSON.stringify(latest, null, 2)}\n`
const current = readFileSync(RELEASES_FILE, 'utf8')

if (write) {
  writeFileSync(RELEASES_FILE, next)
  console.log(current === next ? 'releases.json is already current' : `wrote ${RELEASES_FILE}`)
  process.exit(0)
}

const documented = JSON.parse(current)
let drift = 0
for (const [id, release] of Object.entries(latest.packages)) {
  const was = documented.packages[id]?.version
  const ok = was === release.version
  if (!ok) drift++
  console.log(
    `${ok ? 'ok   ' : 'drift'}  ${PACKAGES[id].label} ${was ?? '(missing)'}${ok ? '' : ` -> ${release.version}`}`,
  )
}
if (current !== next && drift === 0) {
  drift++
  console.log('drift  ranges or scaffold pins changed without a new version')
}
if (drift) {
  console.error(
    `\n${drift} difference(s). Run \`npm run releases:update\` and commit src/data/releases.json.`,
  )
  process.exit(1)
}
console.log('\nsrc/data/releases.json matches every latest release.')
