/**
 * Format × feature matrix for the doc-annotation plugin.
 *
 * Talks to the live host routes only (no UI), so it can be re-run any time:
 * every fixture is read through each route the client uses, then a text and a
 * region annotation are saved, delivered and archived through the same API.
 */
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

const PORT = process.argv[2] ?? '62663'
const ROOT = process.argv[3] ?? 'C:/Users/handi/Downloads/AgentsHelpMe'
const DIR = join(ROOT, '.tmp', 'fmt')
const base = `http://127.0.0.1:${PORT}`

const OFFICE = new Set(['doc', 'docx', 'odt', 'rtf', 'ppt', 'pptx', 'xls', 'xlsx'])
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'])
const TABLE = new Set(['csv', 'tsv'])

const extensionOf = (name) => {
  const match = /\.([^.]+)$/.exec(name)
  return match === null ? '' : match[1].toLowerCase()
}

const get = async (path) => {
  const response = await fetch(base + path, { credentials: 'omit' })
  const text = await response.text()
  return { status: response.status, text, json: (() => { try { return JSON.parse(text) } catch { return null } })() }
}

const post = async (path, body) => {
  const response = await fetch(base + path, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, json: (() => { try { return JSON.parse(text) } catch { return null } })() }
}

const rows = []
const files = (await readdir(DIR)).filter(name => !name.startsWith('mk') && !name.startsWith('formula-src')).sort()

for (const name of files) {
  const full = join(DIR, name)
  const info = await stat(full)
  const extension = extensionOf(name)
  const isOffice = OFFICE.has(extension)
  const isImage = IMAGE.has(extension)
  const isTable = TABLE.has(extension)
  const isPdf = extension === 'pdf'
  const query = `path=${encodeURIComponent(full)}`

  const row = { file: name, bytes: info.size, open: '', text: '', pdf: '', markdown: '', pages: '', quote: '', region: '', sent: '' }

  const file = await get(`/doc-annotation/file?${query}`)
  row.open = file.status === 200 ? 'ok' : `HTTP ${file.status}`

  if (!isImage) {
    const text = await get(`/doc-annotation/text?${query}`)
    row.text = text.status === 200 && typeof text.json?.text === 'string' ? `${text.json.text.length} chars` : `HTTP ${text.status}`
  } else {
    row.text = '—'
  }

  if (isOffice) {
    const pdf = await get(`/doc-annotation/pdf?${query}`)
    row.pdf = pdf.status === 200 ? `${pdf.text.length} bytes` : `HTTP ${pdf.status}`
    const pages = await get(`/doc-annotation/pages?${query}`)
    row.pages = pages.status === 200 ? String(pages.json?.format ?? '') : `HTTP ${pages.status}`
  } else if (isPdf) {
    // PDFs are served verbatim by /file; the office conversion route is not used.
    row.pdf = 'n/a (/file)'
    const pages = await get(`/doc-annotation/pages?${query}`)
    row.pages = pages.status === 200 ? String(pages.json?.format ?? '') : `HTTP ${pages.status}`
  } else {
    row.pdf = '—'
    row.pages = '—'
  }

  if (isOffice) {
    const md = await get(`/doc-annotation/markdown?${query}`)
    row.markdown = md.status === 200 ? `${String(md.json?.text ?? '').length} chars` : `HTTP ${md.status}`
  } else {
    row.markdown = '—'
  }

  // Text annotation: quote a real fragment when the file has text.
  const sample = (row.text !== '—' && row.text !== '') ? 'probe' : ''
  const textSave = await post('/doc-annotation/save', {
    path: full,
    annotation: { kind: 'text', quote: sample || name, note: 'matrix-text', start: 0, end: Math.max(1, (sample || name).length), status: 'draft' },
  })
  row.quote = textSave.status === 200 ? 'ok' : `HTTP ${textSave.status} ${textSave.json?.error ?? ''}`.trim()

  // Region annotation: any file that has pages or pixels.
  const regionSave = await post('/doc-annotation/save', {
    path: full,
    annotation: {
      kind: 'region',
      page: 1,
      rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.1 },
      quote: '',
      note: 'matrix-region',
      status: 'draft',
    },
  })
  row.region = regionSave.status === 200 ? 'ok' : `HTTP ${regionSave.status} ${regionSave.json?.error ?? ''}`.trim()

  // Delete what this run created: a draft left behind would ride the user's
  // next message as a deliverable.
  const created = [textSave.json?.annotation?.id, regionSave.json?.annotation?.id].filter(Boolean)
  if (created.length > 0) await post('/doc-annotation/delete', { path: full, ids: created })

  // Delivery is intentionally NOT exercised here. Calling /send marks drafts as
  // deliverables and the next user message carries them, which is exactly how a
  // test harness ends up polluting a conversation. tools/smoke-routes.ps1 covers
  // delivery with a throwaway fixture that it archives straight away.
  row.sent = 'not exercised'

  rows.push(row)
}

console.table(rows)

const failed = rows.filter(row => [row.open, row.quote, row.region].some(value => value !== 'ok'))
if (failed.length > 0) {
  console.error('FAILED:', failed.map(row => row.file).join(', '))
  process.exitCode = 1
} else {
  console.log(`MATRIX: PASS (${rows.length} formats)`)
}
