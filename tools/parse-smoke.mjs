#!/usr/bin/env node
/**
 * Parser smoke test for the annotated Markdown renderer.
 *
 * client.js is a browser module (it calls window.__ModuleLoader__ at import
 * time), so this extracts the two pure functions and evaluates them as a data
 * module. It proves the parser terminates and produces blocks/segments for the
 * files listed below — the guard against the blank-line infinite loop that
 * froze the page during the first live test.
 *
 * Run with the DSH Electron binary as Node:
 *   ELECTRON_RUN_AS_NODE=1 "<DeepSeek Harness.exe>" tools/parse-smoke.mjs
 */
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const clientPath = join(root, 'client.js')

const source = await readFile(clientPath, 'utf8')
const blocksStart = source.indexOf('function blocksOf(')
const blocksEnd = source.indexOf('// ------------------------------------------------------- offset reading')
const segmentsStart = source.indexOf('function segments(')
const segmentsEnd = source.indexOf('function renderSegments(')
if (blocksStart < 0 || blocksEnd < 0 || segmentsStart < 0 || segmentsEnd < 0) {
  console.error('parse-smoke: cannot locate the parser functions in client.js')
  process.exit(1)
}

const code = [
  source.slice(blocksStart, blocksEnd),
  source.slice(segmentsStart, segmentsEnd),
  'export { blocksOf, segments }',
].join('\n')
const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

const targets = [
  join(root, 'README.md'),
  join(root, 'docs', 'DETAIL.md'),
  join(root, '..', 'DSH文档批注插件_设计稿_20261210.md'),
]

let failed = false
for (const target of targets) {
  let text
  try {
    text = await readFile(target, 'utf8')
  } catch {
    console.log(`skip (missing): ${target}`)
    continue
  }
  const started = Date.now()
  const blocks = module.blocksOf(text)
  let segments = 0
  for (const block of blocks) if (block.text) segments += module.segments(block.text, block.start).length
  const elapsed = Date.now() - started
  const slow = elapsed > 2000
  if (blocks.length === 0 && text.trim() !== '') failed = true
  console.log(`${slow ? 'SLOW' : 'ok'} ${elapsed}ms blocks=${blocks.length} segments=${segments} ${target.split(/[\\/]/).pop()}`)
}

if (failed) {
  console.error('parse-smoke: FAIL (empty block list for a non-empty document)')
  process.exit(1)
}

// Theme-token guard: these names were invented, do not exist in the host theme,
// and produced dark-on-dark surfaces under the light theme.
const banned = ['--dsw-alias-bg-elevated', '--dsw-alias-text-primary', '--dsw-alias-fill-secondary', '--dsw-alias-border-secondary', '--dsw-alias-border-tertiary']
const offenders = banned.filter(name => source.includes(name))
if (offenders.length > 0) {
  console.error(`parse-smoke: FAIL (non-existent theme tokens: ${offenders.join(', ')})`)
  process.exit(1)
}

console.log('parse-smoke: PASS')
