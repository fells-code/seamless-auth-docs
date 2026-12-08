import { readFileSync } from 'node:fs'

// Current release data for every Seamless package. Pages never spell a current version out:
// they write a token such as %%version:express%%, which the Vite plugin below replaces before
// the page is compiled, and the Markdown copy of each page (src/pages/[...slug].md.ts) replaces in
// the same way. `npm run releases:update` rewrites the data file from the registries, so a
// release changes one file. Versions that record history ("from 0.24.0") stay written out.
export const RELEASES_FILE = 'src/data/releases.json'

/** Every package the docs track, keyed by the id tokens use. */
export const PACKAGES = {
  api: {
    label: 'seamless-auth-api',
    source: 'github',
    registryName: 'fells-code/seamless-auth-api',
  },
  edge: {
    label: '@seamless-auth/oidc-provider',
    source: 'npm',
    registryName: '@seamless-auth/oidc-provider',
  },
  core: { label: '@seamless-auth/core', source: 'npm', registryName: '@seamless-auth/core' },
  express: {
    label: '@seamless-auth/express',
    source: 'npm',
    registryName: '@seamless-auth/express',
  },
  fastify: {
    label: '@seamless-auth/fastify',
    source: 'npm',
    registryName: '@seamless-auth/fastify',
  },
  nextjs: { label: '@seamless-auth/nextjs', source: 'npm', registryName: '@seamless-auth/nextjs' },
  client: { label: '@seamless-auth/client', source: 'npm', registryName: '@seamless-auth/client' },
  react: { label: '@seamless-auth/react', source: 'npm', registryName: '@seamless-auth/react' },
  angular: {
    label: '@seamless-auth/angular',
    source: 'npm',
    registryName: '@seamless-auth/angular',
  },
  vue: { label: '@seamless-auth/vue', source: 'npm', registryName: '@seamless-auth/vue' },
  svelte: { label: '@seamless-auth/svelte', source: 'npm', registryName: '@seamless-auth/svelte' },
  'react-native': {
    label: '@seamless-auth/react-native',
    source: 'npm',
    registryName: '@seamless-auth/react-native',
  },
  types: { label: '@seamless-auth/types', source: 'npm', registryName: '@seamless-auth/types' },
  messaging: {
    label: '@seamless-auth/messaging',
    source: 'npm',
    registryName: '@seamless-auth/messaging',
  },
  'messaging-aws': {
    label: '@seamless-auth/messaging-aws',
    source: 'npm',
    registryName: '@seamless-auth/messaging-aws',
  },
  'messaging-twilio': {
    label: '@seamless-auth/messaging-twilio',
    source: 'npm',
    registryName: '@seamless-auth/messaging-twilio',
  },
  cli: { label: 'seamless-cli', source: 'npm', registryName: 'seamless-cli' },
  dashboard: {
    label: 'seamless-auth-admin-dashboard',
    source: 'github',
    registryName: 'fells-code/seamless-auth-admin-dashboard',
  },
  templates: {
    label: 'seamless-templates',
    source: 'github',
    registryName: 'fells-code/seamless-templates',
    options: { packageJson: false },
  },
  go: {
    label: 'seamless-auth-go',
    source: 'go',
    registryName: 'github.com/fells-code/seamless-auth-go',
  },
  python: { label: 'seamless-auth (PyPI)', source: 'pypi', registryName: 'seamless-auth' },
  rust: { label: 'seamless-auth (crates.io)', source: 'crates', registryName: 'seamless-auth' },
}

const npmRanges = (text) =>
  Object.fromEntries(
    Object.entries({ ...JSON.parse(text).dependencies, ...JSON.parse(text).peerDependencies })
      .filter(([name]) => name.startsWith('@seamless-auth/'))
      .sort(([a], [b]) => a.localeCompare(b)),
  )

const matchRange = (name, pattern) => (text) => {
  const match = text.match(pattern)
  if (!match) throw new Error(`no ${name} requirement found`)
  return { [name]: match[1] }
}

/** The starter templates whose adapter and SDK ranges the scaffold table shows. */
export const SCAFFOLD_TEMPLATES = {
  express: { path: 'templates/api/express/package.json', parse: npmRanges },
  fastify: { path: 'templates/api/fastify/package.json', parse: npmRanges },
  nextjs: { path: 'templates/fullstack/nextjs/package.json', parse: npmRanges },
  'react-vite': { path: 'templates/web/react-vite/package.json', parse: npmRanges },
  'react-oauth': { path: 'templates/web/react-oauth/package.json', parse: npmRanges },
  angular: { path: 'templates/web/angular/package.json', parse: npmRanges },
  vue: { path: 'templates/web/vue/package.json', parse: npmRanges },
  svelte: { path: 'templates/web/svelte/package.json', parse: npmRanges },
  expo: { path: 'templates/mobile/expo/package.json', parse: npmRanges },
  gin: {
    path: 'templates/api/gin/go.mod',
    parse: matchRange(
      'github.com/fells-code/seamless-auth-go',
      /github\.com\/fells-code\/seamless-auth-go (v\S+)/,
    ),
  },
  axum: {
    path: 'templates/api/axum/Cargo.toml',
    parse: matchRange('seamless-auth', /^seamless-auth = "([^"]+)"/m),
  },
  fastapi: {
    path: 'templates/api/fastapi/pyproject.toml',
    parse: matchRange('seamless-auth[fastapi]', /"seamless-auth\[fastapi\]([^"]+)"/),
  },
}

let cached
/** The release data, read once per process. */
export function releases() {
  cached ??= JSON.parse(readFileSync(RELEASES_FILE, 'utf8'))
  return cached
}

export const TOKEN = /%%([a-z-]+):([a-z0-9-]+)%%/g

function release(id) {
  const pkg = releases().packages[id]
  if (!pkg) throw new Error(`unknown package id "${id}"`)
  return pkg
}

function minor(version, back = 0) {
  const [major, minorPart] = version.split('.').map(Number)
  return `${major}.${minorPart - back}`
}

// A list of name and range pairs, as segments: names render as inline code.
function rangeSegments(ranges) {
  const entries = Object.entries(ranges)
  if (entries.length === 0) return [{ text: 'None' }]
  return entries.flatMap(([name, range], i) => [
    ...(i ? [{ text: ', ' }] : []),
    { code: name },
    { text: ` ${range}` },
  ])
}

/** The value of one token, as segments of plain text and inline code. */
export function resolveToken(kind, key) {
  const data = releases()
  switch (kind) {
    case 'version':
      return [{ text: release(key).version }]
    case 'date':
      return [{ text: release(key).date }]
    case 'minor':
      return [{ text: minor(release(key).version) }]
    case 'prev-minor':
      return [{ text: minor(release(key).version, 1) }]
    case 'declares':
      return rangeSegments(release(key).declares)
    case 'peers':
      return rangeSegments(release(key).peers)
    case 'scaffold': {
      const value = data.scaffold[key]
      if (typeof value !== 'string') throw new Error(`unknown scaffold pin "${key}"`)
      return [{ text: value }]
    }
    case 'scaffold-declares': {
      const ranges = data.scaffold.templateRanges[key]
      if (!ranges) throw new Error(`unknown scaffold template "${key}"`)
      return rangeSegments(ranges)
    }
    default:
      throw new Error(`unknown token kind "${kind}"`)
  }
}

/**
 * Replaces every token in a string. `markdown` renders inline code with backticks and escapes
 * `|` for table cells and `<`, `{`, `}` for MDX; `plain` is for code, URLs and other literal text.
 */
export function expandTokens(value, mode = 'plain') {
  return value.replace(TOKEN, (_, kind, key) =>
    resolveToken(kind, key)
      .map((segment) => {
        if (mode === 'plain') return segment.code ?? segment.text
        if (segment.code !== undefined) return `\`${segment.code}\``
        return segment.text.replace(/[|<{}]/g, (c) => `\\${c}`)
      })
      .join(''),
  )
}

/**
 * Expands the tokens in an MDX or Markdown source, leaving fenced code plain.
 * @param {string} source
 * @returns {string}
 */
export function expandMarkdownSource(source) {
  let inFence = false
  return source
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence
        return expandTokens(line, 'plain')
      }
      return expandTokens(line, inFence ? 'plain' : 'markdown')
    })
    .join('\n')
}

/**
 * Vite plugin that expands the tokens in Markdown and MDX source before it is compiled, so the
 * pages, their Markdown copies and the llms.txt outputs all see the same text whichever Markdown
 * processor Astro uses.
 */
export function viteReleases() {
  return {
    name: 'seamless-releases',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.mdx?$/.test(id.split('?')[0]) || !code.includes('%%')) return
      try {
        return { code: expandMarkdownSource(code), map: null }
      } catch (error) {
        throw new Error(`${id.split('?')[0]}: ${error.message}`, { cause: error })
      }
    },
  }
}
