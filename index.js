/**
 * Host half of the document-annotation bundle.
 *
 * Owns the annotation store (a JSON file in the profile), the HTTP routes the
 * browser half posts to, and the model-facing `annotations` tool. Both the UI
 * and the tool call the same store functions.
 *
 * Storage deliberately follows Antigravity: local application state keyed by
 * file path, never inside the workspace or git.
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'

/** Cordis function-plugin name. */
export const name = 'doc-annotation'

/** The route carrier and the tool registry. */
export const inject = ['webServer', 'tools']

/** Served file types and the cap for the raw-bytes route. */
const MAX_SERVE_BYTES = 64 * 1024 * 1024

/** Extensions whose pages the host renders itself through the Office kit. */
const OFFICE_EXTENSIONS = new Set(['doc', 'docx', 'odt', 'rtf', 'ppt', 'pptx', 'xls', 'xlsx'])

/** Raster formats that can only be framed, never selected as text. */
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'])

/** Page images cached per document version. */
const MAX_CACHED_PAGES = 240

/**
 * The lowercase extension of a path.
 * @param target - absolute file path.
 * @returns the extension without the dot, or an empty string.
 */
function extensionOf(target) {
  const match = /\.([A-Za-z0-9]+)$/.exec(target)
  return match === null ? '' : match[1].toLowerCase()
}

/**
 * Classify a file by extension.
 * @param extension - lowercase extension.
 * @returns 'text', 'pdf', or 'office'.
 */
function formatOf(extension) {
  if (OFFICE_EXTENSIONS.has(extension)) return 'office'
  if (extension === 'pdf') return 'pdf'
  if (IMAGE_EXTENSIONS.has(extension)) return 'image'
  return 'text'
}

/**
 * The Content-Type to serve a file with.
 * @param target - absolute file path.
 * @returns a media type.
 */
function mediaTypeOf(target) {
  const extension = extensionOf(target)
  if (extension === 'pdf') return 'application/pdf'
  if (extension === 'png') return 'image/png'
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  if (extension === 'webp') return 'image/webp'
  if (extension === 'svg') return 'image/svg+xml'
  return 'text/plain; charset=utf-8'
}

/**
 * Build the Office kit's deferred-read source for one file. The kit only needs
 * a stable key, a version, and a bounded reader; the session scope used by the
 * model-facing tools is not required.
 * @param fsService - the host filesystem service.
 * @param target - absolute file path.
 * @returns the source object the kit expects.
 */
async function officeSource(fsService, target) {
  const resolved = await fsService.resolve(target, {})
  const info = await fsService.stat(resolved)
  return {
    key: `${target}#${info.version}`,
    version: info.version,
    bytes: info.size,
    async read(signal, maxBytes) {
      const bytes = await fsService.readBytes(resolved, signal, maxBytes)
      return { bytes, version: info.version }
    },
  }
}

/**
 * Render one page of an Office document, using the on-disk cache when the
 * document version has not changed.
 * @param ctx - host context.
 * @param settings - effective settings.
 * @param target - absolute file path.
 * @param extension - lowercase extension.
 * @param page - 1-based page number.
 * @param dpi - render resolution.
 * @returns the PNG bytes plus page count and missing fonts.
 */
async function renderPage(ctx, settings, target, extension, page, dpi) {
  const kit = typeof ctx.get === 'function' ? ctx.get('officeKit') : undefined
  const fsService = typeof ctx.get === 'function' ? ctx.get('fs') : undefined
  if (kit === undefined) throw new Error('the Office converter is unavailable in this profile')
  if (fsService === undefined) throw new Error('the host filesystem service is unavailable')
  const info = await stat(target)
  const key = createHash('sha1').update(`${target}|${info.size}|${info.mtimeMs}|${page}|${dpi}`).digest('hex')
  const directory = join(storeDirectory(settings), 'pages')
  const cached = join(directory, `${key}.png`)
  const cachedMeta = join(directory, `${key}.json`)
  try {
    const png = await readFile(cached)
    const meta = JSON.parse(await readFile(cachedMeta, 'utf8'))
    return { png, pageCount: meta.pageCount, missingFonts: meta.missingFonts ?? [] }
  } catch { /* cache miss: render below */ }
  const source = await officeSource(fsService, target)
  const result = await kit.renderImages({
    extension,
    source,
    pages: [page],
    dpi,
    maxImages: 1,
    maxPixels: 16000000,
    maxDimension: 5000,
    maxBytes: 12000000,
  }, AbortSignal.timeout(180000))
  const image = result.images?.[0]
  if (image === undefined) throw new Error(`page ${page} was not rendered`)
  await mkdir(directory, { recursive: true })
  await writeFile(cached, image.png)
  await writeFile(cachedMeta, JSON.stringify({ pageCount: result.pageCount, missingFonts: result.missingFonts ?? [] }))
  await trimPageCache(directory)
  return { png: image.png, pageCount: result.pageCount, missingFonts: result.missingFonts ?? [] }
}

/**
 * Keep the page cache bounded by deleting the least recently written entries.
 * @param directory - the page cache directory.
 */
async function trimPageCache(directory) {
  try {
    const { readdir } = await import('node:fs/promises')
    const names = (await readdir(directory)).filter(name => name.endsWith('.png'))
    if (names.length <= MAX_CACHED_PAGES) return
    const stats = []
    for (const name of names) {
      try {
        const info = await stat(join(directory, name))
        stats.push({ name, mtimeMs: info.mtimeMs })
      } catch { /* vanished */ }
    }
    stats.sort((a, b) => a.mtimeMs - b.mtimeMs)
    const { unlink } = await import('node:fs/promises')
    for (const entry of stats.slice(0, stats.length - MAX_CACHED_PAGES)) {
      await unlink(join(directory, entry.name)).catch(() => {})
      await unlink(join(directory, entry.name.replace(/\.png$/, '.json'))).catch(() => {})
    }
  } catch { /* cache trimming is best effort */ }
}

/** Request bodies are small JSON objects; anything larger is hostile. */
const MAX_BODY_BYTES = 64 * 1024

/** Largest file the read fallback will return. */
const MAX_READ_BYTES = 2 * 1024 * 1024

/**
 * Whether a path is absolute on this platform.
 * @param candidate - the path to test.
 * @returns true for a rooted path.
 */
function isAbsolutePath(candidate) {
  return /^[A-Za-z]:[\\/]/.test(candidate) || candidate.startsWith('\\\\') || candidate.startsWith('/')
}

/** Accepted annotation states. */
const STATUSES = ['draft', 'sent', 'resolved', 'archived', 'stale']

/**
 * Effective settings for this row.
 * @param config - the row's config, possibly empty.
 * @returns settings with defaults applied.
 */
function settingsOf(config) {
  const raw = config && typeof config === 'object' ? config : {}
  return {
    defaultView: raw.defaultView === 'builtin' ? 'builtin' : 'annotated',
    clearOnSend: raw.clearOnSend === true,
    theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'auto',
    attachMode: raw.attachMode === 'message' ? 'message' : 'context',
    maxAnnotationsPerFile: Number.isFinite(raw.maxAnnotationsPerFile) ? raw.maxAnnotationsPerFile : 500,
    storageDir: typeof raw.storageDir === 'string' && raw.storageDir !== '' ? raw.storageDir : undefined,
  }
}

/**
 * Directory holding the annotation store.
 *
 * The desktop host is launched as `dsh <installDir> <profileDir> ...`, so the
 * profile directory is recoverable from argv even when `DSH_PROFILE_DIR` is
 * absent from the environment.
 * @param settings - effective settings.
 * @returns an absolute directory path.
 */
function storeDirectory(settings) {
  if (settings.storageDir !== undefined) return settings.storageDir
  const profile = profileDirectory()
  if (profile !== undefined) return join(profile, 'storage', 'doc-annotation')
  return join(homedir(), '.dsh', 'doc-annotation')
}

/**
 * Recover the active profile directory from the environment or argv.
 * @returns the profile directory, or undefined when neither names one.
 */
function profileDirectory() {
  const fromEnv = process.env.DSH_PROFILE_DIR
  if (typeof fromEnv === 'string' && fromEnv !== '') return fromEnv
  for (const argument of process.argv) {
    if (typeof argument !== 'string') continue
    if (/[\\/]profiles[\\/][^\\/]+$/.test(argument) && /\.dsh/i.test(argument)) return argument
  }
  return undefined
}

/**
 * Resolve a requested document path to a readable absolute path.
 *
 * Absolute paths are taken as-is. A workspace-relative path is tried against
 * every registered workspace root, so an address that names a file relatively
 * still opens without the browser knowing the root.
 * @param ctx - host context.
 * @param requested - the path from the query string.
 * @returns the first existing absolute path, or undefined.
 */
async function resolveDocumentPath(ctx, requested) {
  let roots = []
  try {
    const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
    const list = typeof registry?.list === 'function' ? registry.list() : []
    roots = list.map(entry => entry?.directory ?? entry?.path ?? entry?.root ?? entry?.folder).filter(value => typeof value === 'string')
  } catch { /* registry absent: no roots to try */ }

  if (isAbsolutePath(requested)) {
    // Report the workspace-relative form when the file sits under a root: that
    // is the key annotations are stored under.
    for (const root of roots) {
      const relative = relativeTo(root, requested)
      if (relative !== undefined) return { target: requested, relative }
    }
    return { target: requested, relative: undefined }
  }
  for (const root of roots) {
    const candidate = join(root, requested)
    try {
      const info = await stat(candidate)
      if (info.isFile()) return { target: candidate, relative: requested }
    } catch { /* try the next root */ }
  }
  return undefined
}

/**
 * Express an absolute path relative to a root, when it is inside that root.
 * @param root - workspace directory.
 * @param target - absolute file path.
 * @returns the relative path with forward slashes, or undefined.
 */
function relativeTo(root, target) {
  const normalizedRoot = root.replace(/[\\/]+$/, '')
  const normalizedTarget = target.replace(/\\/g, '/')
  const normalizedBase = normalizedRoot.replace(/\\/g, '/')
  if (!normalizedTarget.toLowerCase().startsWith(normalizedBase.toLowerCase() + '/')) return undefined
  return normalizedTarget.slice(normalizedBase.length + 1)
}

/**
 * Read the store, tolerating a missing or unreadable file.
 * @param settings - effective settings.
 * @returns the store document.
 */
async function readStore(settings) {
  const file = join(storeDirectory(settings), 'annotations.json')
  try {
    const text = await readFile(file, 'utf8')
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || typeof parsed.files !== 'object' || parsed.files === null) {
      return { version: 1, files: {} }
    }
    // Keep meta: delivery receipts live there, and dropping it on read
    // would silently erase the history on the next write.
    const meta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {}
    return { version: 1, files: parsed.files, meta }
  } catch {
    return { version: 1, files: {} }
  }
}

/**
 * Replace the store atomically so a crashed write cannot truncate it.
 * @param settings - effective settings.
 * @param store - the whole store document.
 */
async function writeStore(settings, store) {
  const dir = storeDirectory(settings)
  await mkdir(dir, { recursive: true })
  const file = join(dir, 'annotations.json')
  const temporary = `${file}.${randomUUID()}.tmp`
  await writeFile(temporary, JSON.stringify({ version: 1, files: store.files, meta: store.meta ?? {} }, null, 2), 'utf8')
  await rename(temporary, file)
}

/**
 * Annotations recorded for one file, or an empty list.
 * @param store - the store document.
 * @param path - absolute file path.
 * @returns the file entry's annotations.
 */
function annotationsOf(store, path) {
  const entry = store.files[path]
  return entry && Array.isArray(entry.annotations) ? entry.annotations : []
}

/**
 * Normalize one annotation coming from the browser.
 * @param input - untrusted annotation fields.
 * @param existing - the stored annotation with the same id, when updating.
 * @param limit - maximum annotations kept per file.
 * @returns a complete annotation, or a failure reason.
 */
/** Largest crop image kept inline in the store (base64 characters). */
const MAX_CROP_CHARS = 160000

/**
 * Clamp a page-relative rectangle to 0..1.
 * @param rect - untrusted rectangle.
 * @returns the normalized rectangle, or undefined when unusable.
 */
function normalizeRect(rect) {
  if (!rect || typeof rect !== 'object') return undefined
  const x = Number(rect.x)
  const y = Number(rect.y)
  const w = Number(rect.w ?? rect.width)
  const h = Number(rect.h ?? rect.height)
  if (![x, y, w, h].every(value => Number.isFinite(value))) return undefined
  if (w <= 0 || h <= 0) return undefined
  // Fit the rectangle inside the page instead of clipping it at the edge: a
  // box starting at y = 1 would otherwise collapse to zero height.
  const width = Math.min(w, 1)
  const height = Math.min(h, 1)
  const left = Math.min(Math.max(x, 0), 1 - width)
  const top = Math.min(Math.max(y, 0), 1 - height)
  return { x: round4(left), y: round4(top), w: round4(width), h: round4(height) }
}

/**
 * Round a fraction to four decimals so the store stays readable.
 * @param value - number in 0..1.
 * @returns the rounded number.
 */
function round4(value) {
  return Math.round(value * 10000) / 10000
}

function normalizeAnnotation(input, existing, limit) {
  if (!input || typeof input !== 'object') return { error: 'annotation must be an object' }
  const kind = input.kind === 'region' || existing?.kind === 'region' ? 'region' : 'text'
  const quote = typeof input.quote === 'string' ? input.quote.trim() : ''
  const note = typeof input.note === 'string' ? input.note : ''
  let start = Number.isInteger(input.start) ? input.start : existing?.start
  let end = Number.isInteger(input.end) ? input.end : existing?.end
  let page = Number.isInteger(input.page) ? input.page : existing?.page
  let rect = normalizeRect(input.rect) ?? (existing?.rect ? normalizeRect(existing.rect) : undefined)
  let crop = typeof input.crop === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(input.crop)
    ? input.crop
    : existing?.crop
  if (typeof crop === 'string' && crop.length > MAX_CROP_CHARS) crop = undefined
  if (kind === 'region') {
    if (!Number.isInteger(page) || page < 1) return { error: 'page must be a positive integer for a region annotation' }
    if (rect === undefined) return { error: 'rect must be {x, y, w, h} in 0..1 for a region annotation' }
    if (quote === '' && note.trim() === '') return { error: 'a region annotation needs a note or a quote' }
    if (!Number.isInteger(start)) start = 0
    if (!Number.isInteger(end)) end = 0
  } else {
    if (quote === '') return { error: 'quote must be a non-empty string' }
    if (!Number.isInteger(start) || !Number.isInteger(end) || end < start) {
      return { error: 'start and end must be integers with end >= start' }
    }
  }
  if (limit !== undefined && existing === undefined && limit <= 0) return { error: 'no annotation slots left' }
  const status = STATUSES.includes(input.status) ? input.status : 'draft'
  const now = new Date().toISOString()
  return {
    value: {
      id: typeof input.id === 'string' && input.id !== '' ? input.id : `an_${randomUUID()}`,
      kind,
      quote,
      note,
      ...(kind === 'region'
        ? {
          page,
          rect,
          ...(typeof crop === 'string' ? { crop } : {}),
        }
        : {}),
      start,
      end,
      line: Number.isInteger(input.line) ? input.line : (existing?.line ?? 0),
      prefix: typeof input.prefix === 'string' ? input.prefix : (existing?.prefix ?? ''),
      suffix: typeof input.suffix === 'string' ? input.suffix : (existing?.suffix ?? ''),
      heading: typeof input.heading === 'string' ? input.heading : (existing?.heading ?? ''),
      address: typeof input.address === 'string' && input.address !== '' ? input.address : (existing?.address ?? ''),
      replies: Array.isArray(input.replies)
        ? input.replies.filter(reply => reply && typeof reply === 'object').map(reply => ({
          id: typeof reply.id === 'string' && reply.id !== '' ? reply.id : `re_${randomUUID()}`,
          at: typeof reply.at === 'string' ? reply.at : new Date().toISOString(),
          by: reply.by === 'agent' ? 'agent' : 'user',
          text: typeof reply.text === 'string' ? reply.text : '',
        }))
        : (existing?.replies ?? []),
      status,
      createdAt: existing?.createdAt ?? now,
      sentAt: status === 'sent' ? (existing?.sentAt ?? now) : (existing?.sentAt ?? null),
      resolvedAt: status === 'resolved' ? (existing?.resolvedAt ?? now) : (existing?.resolvedAt ?? null),
      archivedAt: status === 'archived' ? (existing?.archivedAt ?? now) : null,
    },
  }
}

/**
 * Insert or update one annotation and persist the store.
 * @param settings - effective settings.
 * @param path - absolute file path.
 * @param input - untrusted annotation fields.
 * @returns the stored annotation, or a failure reason.
 */
async function saveAnnotation(settings, path, input) {
  if (typeof path !== 'string' || path === '') return { error: 'path is required' }
  const store = await readStore(settings)
  const list = annotationsOf(store, path)
  const existingIndex = typeof input?.id === 'string' ? list.findIndex(item => item.id === input.id) : -1
  const limit = existingIndex >= 0 ? undefined : settings.maxAnnotationsPerFile
  const normalized = normalizeAnnotation(input, existingIndex >= 0 ? list[existingIndex] : undefined, limit)
  if ('error' in normalized) return normalized
  const annotation = normalized.value
  // Saving the same draft twice (a button and its keyboard handler can both
  // fire) must not create a second annotation: the duplicate quote block the
  // client then inserts cannot be told apart or removed.
  if (existingIndex < 0) {
    const twin = list.find(item => item.status === 'draft'
      && item.kind === annotation.kind
      && (item.start ?? 0) === (annotation.start ?? 0)
      && (item.end ?? 0) === (annotation.end ?? 0)
      && String(item.quote ?? '') === String(annotation.quote ?? '')
      && String(item.note ?? '') === String(annotation.note ?? ''))
    if (twin !== undefined) return { annotation: twin, existing: true }
  }
  if (existingIndex >= 0) list[existingIndex] = annotation
  else list.push(annotation)
  store.files[path] = { path, updatedAt: new Date().toISOString(), annotations: list }
  await writeStore(settings, store)
  return { annotation }
}

/**
 * Change the status of stored annotations.
 * @param settings - effective settings.
 * @param path - absolute file path.
 * @param ids - annotation ids to change.
 * @param status - target status.
 * @returns the changed annotations, or a failure reason.
 */
async function setStatus(settings, path, ids, status) {
  if (typeof path !== 'string' || path === '') return { error: 'path is required' }
  if (!Array.isArray(ids) || ids.length === 0) return { error: 'ids must be a non-empty array' }
  if (!STATUSES.includes(status)) return { error: `status must be one of ${STATUSES.join(', ')}` }
  const store = await readStore(settings)
  const list = annotationsOf(store, path)
  const now = new Date().toISOString()
  const changed = []
  for (const annotation of list) {
    if (!ids.includes(annotation.id)) continue
    annotation.status = status
    if (status === 'sent') annotation.sentAt = annotation.sentAt ?? now
    if (status === 'resolved') annotation.resolvedAt = now
    if (status === 'archived') annotation.archivedAt = now
    if (status === 'draft') {
      // Recalled for another round: keep the history, drop the closing stamps.
      annotation.sentAt = null
      annotation.resolvedAt = null
      annotation.archivedAt = null
    }
    changed.push(annotation)
  }
  if (changed.length === 0) return { error: 'no annotation matched' }
  store.files[path] = { path, updatedAt: now, annotations: list }
  await writeStore(settings, store)
  return { annotations: changed }
}

/**
 * Remove annotations and persist the store.
 * @param settings - effective settings.
 * @param path - absolute file path.
 * @param ids - annotation ids to remove.
 * @returns the removed ids, or a failure reason.
 */
async function removeAnnotations(settings, path, ids) {
  if (typeof path !== 'string' || path === '') return { error: 'path is required' }
  if (!Array.isArray(ids) || ids.length === 0) return { error: 'ids must be a non-empty array' }
  const store = await readStore(settings)
  const list = annotationsOf(store, path)
  const kept = list.filter(annotation => !ids.includes(annotation.id))
  if (kept.length === list.length) return { error: 'no annotation matched' }
  store.files[path] = { path, updatedAt: new Date().toISOString(), annotations: kept }
  await writeStore(settings, store)
  return { removed: ids }
}

/**
 * Append one reply to an annotation's thread.
 * @param settings - effective settings.
 * @param path - absolute file path as stored.
 * @param id - annotation id.
 * @param text - reply body.
 * @param by - 'user' or 'agent'.
 * @returns the updated annotation, or a failure reason.
 */
async function appendReply(settings, path, id, text, by) {
  if (typeof path !== 'string' || path === '') return { error: 'path is required' }
  const body = typeof text === 'string' ? text.trim() : ''
  if (body === '') return { error: 'reply text is required' }
  const store = await readStore(settings)
  const list = annotationsOf(store, path)
  const annotation = list.find(entry => entry.id === id)
  if (annotation === undefined) return { error: 'no annotation matched' }
  annotation.replies = Array.isArray(annotation.replies) ? annotation.replies : []
  annotation.replies.push({
    id: `re_${randomUUID()}`,
    at: new Date().toISOString(),
    by: by === 'agent' ? 'agent' : 'user',
    text: body,
  })
  // A human reply continues the discussion, so the annotation goes back into
  // the pending set and rides along with the next message. An agent reply must
  // not re-arm delivery, or the two sides would echo each other forever.
  if (by !== 'agent') {
    annotation.status = 'draft'
    annotation.sentAt = null
    annotation.resolvedAt = null
  }
  store.files[path] = { path, updatedAt: new Date().toISOString(), annotations: list }
  await writeStore(settings, store)
  return { annotation }
}

/**
 * JSON response with no-store caching.
 *
 * The desktop page lives on the `dsh-app:` scheme while these routes live on
 * the loopback HTTP origin, so every response carries permissive CORS headers
 * for this locally stored, non-credentialed data.
 * @param res - the response.
 * @param status - HTTP status.
 * @param payload - JSON body.
 */
function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
  res.setHeader('access-control-allow-headers', 'content-type')
  res.end(JSON.stringify(payload))
}

/**
 * Answer a CORS preflight.
 * @param res - the response.
 */
function sendPreflight(res) {
  res.statusCode = 204
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
  res.setHeader('access-control-allow-headers', 'content-type')
  res.setHeader('access-control-max-age', '600')
  res.end()
}

/**
 * Read a bounded JSON body.
 * @param req - the request.
 * @returns the parsed body, or undefined when it is not JSON or too large.
 */
async function readBody(req) {
  const type = String(req.headers['content-type'] ?? '')
  if (!type.toLowerCase().startsWith('application/json')) return undefined
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return undefined
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

/**
 * Ask the composition's connection service whether this request is untrusted.
 * @param ctx - host context.
 * @param req - the request.
 * @returns a rejection status, or undefined.
 */
function rejectionStatus(ctx, req) {
  try {
    const connection = ctx.connection
    if (connection === undefined || connection === null) return undefined
    return connection.requestRejection({ headers: req.headers })
  } catch {
    return undefined
  }
}

/**
 * Render the annotation list for the model.
 * @param files - store files filtered to the query.
 * @param status - status filter, when any.
 * @returns a bounded plain-text listing.
 */
/**
 * Turn the crops stored on region annotations into attachment refs the tool
 * result can carry as image blocks.
 * @param ctx - host context.
 * @param files - store entries keyed by path.
 * @param status - optional status filter.
 * @returns attachment refs, oldest first.
 */
async function collectCropAttachments(ctx, files, status) {
  const attachments = typeof ctx.get === 'function' ? ctx.get('attachments') : undefined
  if (attachments === undefined) return []
  const images = []
  for (const [path, entry] of Object.entries(files ?? {})) {
    for (const annotation of entry?.annotations ?? []) {
      if (status !== undefined && annotation.status !== status) continue
      if (annotation.status === 'archived') continue
      if (annotation.kind !== 'region' || typeof annotation.crop !== 'string') continue
      const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(annotation.crop)
      if (match === null) continue
      const bytes = Buffer.from(match[2], 'base64')
      if (bytes.byteLength > 400_000) continue
      images.push({ bytes, mediaType: match[1], path, annotation })
    }
  }
  if (images.length === 0) return []
  const refs = []
  for (const image of images.slice(-8)) {
    try {
      const saved = await attachments.saveImages([{
        data: image.bytes,
        mediaType: image.mediaType,
        name: `annotation-${image.annotation.id}.png`,
      }])
      if (Array.isArray(saved) && saved[0] !== undefined) refs.push(saved[0])
    } catch { /* attachments unavailable: the text still carries the coords */ }
  }
  return refs
}

/**
 * Read one entry of a ZIP container (DOCX/ODT) into bytes.
 * @param buffer - the archive bytes.
 * @param wanted - entry name to find.
 * @returns the inflated bytes, or undefined when absent.
 */
async function readZipEntry(buffer, wanted) {
  const { inflateRawSync } = await import('node:zlib')
  let end = -1
  for (let index = buffer.length - 22; index >= 0 && index > buffer.length - 66000; index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) { end = index; break }
  }
  if (end < 0) return undefined
  const count = buffer.readUInt16LE(end + 10)
  let offset = buffer.readUInt32LE(end + 16)
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) return undefined
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.slice(offset + 46, offset + 46 + nameLength).toString('utf8')
    if (name === wanted) {
      const localNameLength = buffer.readUInt16LE(localOffset + 26)
      const localExtraLength = buffer.readUInt16LE(localOffset + 28)
      const start = localOffset + 30 + localNameLength + localExtraLength
      const raw = buffer.slice(start, start + compressedSize)
      return method === 0 ? raw : inflateRawSync(raw)
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  return undefined
}

/**
 * Turn a DOCX document part into plain text with paragraph breaks.
 * @param xml - word/document.xml contents.
 * @returns the extracted text.
 */
function docxXmlToText(xml) {
  const paragraphs = xml.split(/<w:p[ >]/).slice(1)
  const out = []
  for (const paragraph of paragraphs) {
    const pieces = []
    for (const match of paragraph.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)) {
      if (match[1] !== undefined) pieces.push(match[1])
      else if (match[0].startsWith('<w:tab')) pieces.push('\t')
      else pieces.push('\n')
    }
    const text = pieces.join('')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/[ \t]+\n/g, '\n')
      .trim()
    if (text !== '') out.push(text)
  }
  return out.join('\n\n')
}

/**
 * Extract readable text from an Office document without third-party packages.
 * DOCX and ODT are ZIP+XML; the LibreOffice kit covers the remaining binary
 * formats through a plain-text conversion.
 * @param ctx - host context.
 * @param target - absolute file path.
 * @returns the extracted text.
 */
/**
 * Convert one Office document to PDF bytes, cached per file version so repeat
 * views do not pay the conversion cost again.
 * @param ctx - host context.
 * @param settings - effective settings.
 * @param target - absolute file path.
 * @param extension - lowercase extension.
 * @returns the PDF bytes.
 */
async function officeAsPdf(ctx, settings, target, extension) {
  const kit = typeof ctx.get === 'function' ? ctx.get('officeKit') : undefined
  const fsService = typeof ctx.get === 'function' ? ctx.get('fs') : undefined
  if (kit === undefined) throw new Error('the Office converter is unavailable in this profile')
  if (fsService === undefined) throw new Error('the host filesystem service is unavailable')
  const info = await stat(target)
  const directory = join(storeDirectory(settings), 'pdf')
  const key = createHash('sha1').update(`${target}|${info.size}|${info.mtimeMs}`).digest('hex')
  const cached = join(directory, `${key}.pdf`)
  try {
    return await readFile(cached)
  } catch { /* cache miss */ }
  const source = await officeSource(fsService, target)
  const result = await kit.convert({ extension, source }, AbortSignal.timeout(180000))
  const bytes = result.pdf
  await mkdir(directory, { recursive: true })
  await writeFile(cached, bytes)
  await trimPdfCache(directory)
  return bytes
}

/**
 * Keep the converted-PDF cache bounded.
 * @param directory - cache directory.
 */
async function trimPdfCache(directory) {
  try {
    const { readdir, unlink } = await import('node:fs/promises')
    const names = (await readdir(directory)).filter(name => name.endsWith('.pdf'))
    if (names.length <= 40) return
    const stats = []
    for (const name of names) {
      try { stats.push({ name, mtimeMs: (await stat(join(directory, name))).mtimeMs }) } catch { /* vanished */ }
    }
    stats.sort((a, b) => a.mtimeMs - b.mtimeMs)
    for (const entry of stats.slice(0, stats.length - 40)) {
      await unlink(join(directory, entry.name)).catch(() => {})
    }
  } catch { /* best effort */ }
}

/**
 * Extensions pandoc can read as a document format.
 */
const PANDOC_FORMATS = { docx: 'docx', odt: 'odt', rtf: 'rtf', doc: 'doc', pptx: 'pptx' }

/**
 * Convert an Office document to Markdown, keeping formulas as LaTeX.
 *
 * pandoc maps Word's OMML equations to `$...$` / `$$...$$`, so the annotated
 * view renders them with MathML instead of the pixels of a rendered page.
 * The result is cached next to the PDF cache, keyed by path, size and mtime.
 * @param settings - effective settings (for the storage directory).
 * @param source - absolute path of the document.
 * @returns the Markdown text.
 */
async function convertOfficeToMarkdown(settings, source) {
  const info = await stat(source)
  const key = createHash('sha1').update(`${source}|${info.size}|${info.mtimeMs}`).digest('hex')
  const directory = join(storeDirectory(settings), 'markdown')
  await mkdir(directory, { recursive: true })
  const target = join(directory, `${key}.md`)
  try {
    return await readFile(target, 'utf8')
  } catch { /* not cached yet */ }
  const format = PANDOC_FORMATS[extensionOf(source)] ?? 'docx'
  const args = ['-f', format, '-t', 'gfm+tex_math_dollars', '--wrap=none', source, '-o', target]
  await new Promise((resolve, reject) => {
    execFile('pandoc', args, { windowsHide: true }, (error, _stdout, stderr) => {
      if (error) {
        reject(new Error(`pandoc failed: ${String(stderr || error.message).slice(0, 300)}`))
        return
      }
      resolve()
    })
  })
  return readFile(target, 'utf8')
}

async function extractDocumentText(ctx, target) {
  const extension = extensionOf(target)
  const bytes = await readFile(target)
  // Plain text, CSV, Markdown and code are already their own text: reading
  // them as UTF-8 is both faster and lossless.
  if (!OFFICE_EXTENSIONS.has(extension) && extension !== 'pdf') {
    return bytes.toString('utf8')
  }
  if (extension === 'docx') {
    const part = await readZipEntry(bytes, 'word/document.xml')
    if (part === undefined) throw new Error('word/document.xml not found in the archive')
    return docxXmlToText(part.toString('utf8'))
  }
  if (extension === 'odt') {
    const part = await readZipEntry(bytes, 'content.xml')
    if (part === undefined) throw new Error('content.xml not found in the archive')
    return part.toString('utf8')
      .replace(/<text:p[^>]*>/g, '\n\n').replace(/<text:tab\/>/g, '\t').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n').trim()
  }
  const kit = typeof ctx.get === 'function' ? ctx.get('officeKit') : undefined
  const fsService = typeof ctx.get === 'function' ? ctx.get('fs') : undefined
  if (kit === undefined || fsService === undefined) throw new Error(`text extraction for .${extension} needs the Office converter`)
  const source = await officeSource(fsService, target)
  const output = await kit.convertTo({
    extension,
    source,
    format: 'txt',
    output: { owner: 'doc-annotation', name: `text-${Date.now()}.txt` },
  }, AbortSignal.timeout(180000))
  return await readFile(output.path, 'utf8')
}

function renderList(files, status) {
  const lines = []
  let shown = 0
  const LIMIT = 20
  let total = 0
  for (const entry of Object.values(files)) {
    for (const annotation of entry.annotations ?? []) {
      if (status !== undefined && annotation.status !== status) continue
      // Archived annotations stay on disk but leave the working view.
      if (status === undefined && annotation.status === 'archived') continue
      total += 1
      if (shown >= LIMIT) continue
      const where = annotation.kind === 'region'
        ? `page ${annotation.page}`
        : `line ${annotation.line}`
      const head = `- [${annotation.status}] ${entry.path}:${where} ${annotation.id}`
      const quote = annotation.quote.length > 160 ? `${annotation.quote.slice(0, 160)}…` : annotation.quote
      lines.push(head, `  quote: ${quote.replace(/\s+/g, ' ')}`, `  note: ${(annotation.note || '(none)').replace(/\s+/g, ' ')}`)
      const replies = Array.isArray(annotation.replies) ? annotation.replies : []
      for (const reply of replies.slice(-3)) {
        lines.push(`  ${reply.by === 'agent' ? 'agent' : 'user'}: ${String(reply.text ?? '').replace(/\s+/g, ' ').slice(0, 200)}`)
      }
      if (replies.length > 3) lines.push(`  … ${replies.length - 3} earlier repl${replies.length - 3 === 1 ? 'y' : 'ies'} omitted`)
      shown += 1
    }
  }
  if (total === 0) return 'No annotations match.'
  if (total > shown) lines.push(`… ${total - shown} more annotation(s) omitted; narrow with file or status.`)
  return lines.join('\n')
}

/**
 * Mark (or drop) the annotations quoted by one user message.
 *
 * The browser inserts each annotation as a `## User Comment · <id>` block inside
 * the composer's quote text, so the Host can settle them from the committed
 * message instead of guessing when the editor was submitted.
 * @param settings - effective settings.
 * @param text - the committed user message text.
 * @returns the number of annotations settled.
 */
async function settleQuotedAnnotations(settings, text, tag) {
  const ids = [...text.matchAll(/## User Comment · (an_[A-Za-z0-9-]+)/g)].map(match => match[1])
  await logInjection(settings, 'settle tag=' + String(tag || 'unknown') + ' ids=' + ids.join(','))
  if (ids.length === 0) return 0
  const store = await readStore(settings)
  let settled = 0
  for (const [path, entry] of Object.entries(store.files)) {
    const list = Array.isArray(entry.annotations) ? entry.annotations : []
    const hit = list.filter(annotation => ids.includes(annotation.id))
    if (hit.length === 0) continue
    if (settings.clearOnSend) {
      store.files[path] = { ...entry, updatedAt: new Date().toISOString(), annotations: list.filter(annotation => !ids.includes(annotation.id)) }
    } else {
      const now = new Date().toISOString()
      for (const annotation of hit) {
        annotation.status = 'sent'
        annotation.sentAt = annotation.sentAt ?? now
      }
      store.files[path] = { ...entry, updatedAt: now, annotations: list }
    }
    settled += hit.length
  }
  if (settled > 0) await writeStore(settings, store)
  return settled
}

/**
 * Record that a batch of annotations went out, so the UI can show a receipt
 * even in context mode where no chat bubble appears.
 * @param settings - effective settings.
 * @param count - how many annotations were delivered.
 * @param mode - 'context' or 'message'.
 */
async function logInjection(settings, message) {
  try {
    const directory = storeDirectory(settings)
    await mkdir(directory, { recursive: true })
    const { appendFile } = await import('node:fs/promises')
    await appendFile(join(directory, 'injection.log'), new Date().toISOString() + ' ' + message + '\n', 'utf8')
  } catch { /* logging is best effort */ }
}

async function recordDelivery(settings, drafts, mode, text) {
  const list = Array.isArray(drafts) ? drafts : []
  if (list.length === 0) return
  const store = await readStore(settings)
  const at = new Date().toISOString()
  const entry = {
    at,
    mode,
    count: list.length,
    ids: list.map(draft => draft.id),
    // The exact payload: a later agent (or a human) can replay what was sent,
    // not just when it happened.
    text: typeof text === 'string' ? text : '',
  }
  const previous = Array.isArray(store.meta?.deliveries) ? store.meta.deliveries : []
  store.meta = {
    ...(store.meta ?? {}),
    lastDelivery: { at, count: entry.count, mode },
    deliveries: [...previous, entry].slice(-100),
  }
  await writeStore(settings, store)
}

/**
 * The composer block text for one annotation.
 * @param annotation - stored annotation.
 * @returns the message block.
 */
function commentBlock(annotation) {
  const header = `## User Comment · ${annotation.id}`
  if (annotation.kind === 'region') {
    const rect = annotation.rect ?? {}
    const percent = (value) => `${Math.round(Number(value ?? 0) * 100)}%`
    return [
      header,
      `Where: page ${annotation.page} · region x ${percent(rect.x)} y ${percent(rect.y)} w ${percent(rect.w)} h ${percent(rect.h)}`,
      `Quote: ${String(annotation.quote ?? '').replace(/\s+/g, ' ') || '(无摘录，按位置定位)'}`,
      `Comment: ${annotation.note || '(无备注)'}`,
      'Look at the page region yourself: a crop of it is stored with the annotation as crop (data URL), the page is page N of the same file, and the page image is at /doc-annotation/page. Do not ask the user to describe it.',
    ].join('\n')
  }
  return [
    header,
    `File: ${annotation.line} 行`,
    `Quote: ${String(annotation.quote ?? '').replace(/\s+/g, ' ')}`,
    `Comment: ${annotation.note || '(无备注)'}`,
  ].join('\n')
}

/**
 * Every annotation still waiting to be delivered.
 * @param settings - effective settings.
 * @returns the draft annotations, oldest file first.
 */
async function collectDrafts(settings) {
  const store = await readStore(settings)
  const drafts = []
  for (const entry of Object.values(store.files)) {
    for (const annotation of entry.annotations ?? []) {
      if (annotation.status === 'draft') drafts.push(annotation)
    }
  }
  return drafts
}

/**
 * The text delivered to the model for a batch of pending annotations.
 * @param drafts - annotations to include.
 * @returns the attachment text.
 */
function attachmentText(drafts) {
  return `（随上一条消息一起提交的 ${drafts.length} 条批注）\n\n${drafts.map(commentBlock).join('\n\n')}`
}

/**
 * Send every draft annotation to one session as a user message.
 *
 * The composer's editor actions are not reachable from a document/plugin seat,
 * so the Host submits the message itself and the session event listener then
 * settles the annotations that the message quotes.
 * @param ctx - host context.
 * @param settings - effective settings.
 * @param sessionId - the session to prompt.
 * @returns the number of annotations sent, or a failure reason.
 */
async function sendDraftAnnotations(ctx, settings, sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return { error: 'session is required' }
  const store = await readStore(settings)
  const drafts = []
  for (const [path, entry] of Object.entries(store.files)) {
    for (const annotation of entry.annotations ?? []) {
      if (annotation.status === 'draft') drafts.push({ path, annotation })
    }
  }
  // Nothing pending is normal: the previous turn may have delivered them, so
  // report a zero count instead of failing the click with HTTP 400.
  if (drafts.length === 0) return { sent: 0, message: '没有待发送的批注；可能已随上一条消息发出。' }
  const attachment = drafts.map(row => commentBlock(row.annotation)).join('\n\n')
  const text = attachment
  const controller = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
  if (controller === undefined || typeof controller.prompt !== 'function') {
    return { error: 'session controller unavailable' }
  }
  try {
    const result = await controller.prompt({
      sessionId,
      requestId: randomUUID(),
      content: [{ type: 'text', text }],
      mode: 'queue',
    }, AbortSignal.timeout(15000))
    if (result?.accepted !== true) {
      return { error: `prompt rejected: ${JSON.stringify(result ?? null).slice(0, 200)}` }
    }
  await settleQuotedAnnotations(settings, text, 'send')
    await recordDelivery(settings, drafts, 'message', attachment)
    return { sent: drafts.length }
  } catch (error) {
    return { error: String(error?.message ?? error) }
  }
}

/**
 * Host plugin body.
 * @param ctx - host context.
 * @param config - the row's config.
 */
export function apply(ctx, config) {
  const settings = settingsOf(config)

  // Resume after a client-side restart: tools/restart-and-wake.ps1 leaves a
  // marker, and the host queues that prompt back into the session so the work
  // continues without the user re-typing anything.
  ctx.effect(() => {
    const marker = join(storeDirectory(settings), '.resume.json')
    const timer = setTimeout(async () => {
      let payload
      try {
        payload = JSON.parse(await readFile(marker, 'utf8'))
      } catch {
        return
      }
      try {
        const at = Date.parse(String(payload?.at ?? ''))
        if (!Number.isFinite(at) || Date.now() - at > 15 * 60 * 1000) return
        const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
        const text = typeof payload?.prompt === 'string' && payload.prompt !== ''
          ? payload.prompt
          : '继续上一个任务。'
        const controller = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
        if (sessionId === '' || controller === undefined) return
        await controller.prompt({
          sessionId,
          requestId: randomUUID(),
          content: [{ type: 'text', text }],
          mode: 'queue',
        }, AbortSignal.timeout(15000))
        await rename(marker, `${marker}.done`).catch(() => {})
      } catch { /* resume is best effort */ }
    }, 8000)
    return () => clearTimeout(timer)
  }, 'doc-annotation: resume after restart')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/all',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (rejectionStatus(ctx, req) !== undefined) {
        sendJson(res, 403, { error: 'untrusted caller' })
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'GET only' })
        return
      }
      const store = await readStore(settings)
      sendJson(res, 200, { ...store, settings: { clearOnSend: settings.clearOnSend, defaultView: settings.defaultView, theme: settings.theme, attachMode: settings.attachMode } })
    },
  }), 'doc-annotation: GET /doc-annotation/all')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/save',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (rejectionStatus(ctx, req) !== undefined) {
        sendJson(res, 403, { error: 'untrusted caller' })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      const body = await readBody(req)
      if (body === undefined) {
        sendJson(res, 400, { error: 'expected a small JSON body' })
        return
      }
      const result = await saveAnnotation(settings, body.path, body.annotation)
      sendJson(res, 'error' in result ? 400 : 200, result)
    },
  }), 'doc-annotation: POST /doc-annotation/save')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/status',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (rejectionStatus(ctx, req) !== undefined) {
        sendJson(res, 403, { error: 'untrusted caller' })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      const body = await readBody(req)
      if (body === undefined) {
        sendJson(res, 400, { error: 'expected a small JSON body' })
        return
      }
      const result = await setStatus(settings, body.path, body.ids, body.status)
      sendJson(res, 'error' in result ? 400 : 200, result)
    },
  }), 'doc-annotation: POST /doc-annotation/status')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/reply',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (rejectionStatus(ctx, req) !== undefined) {
        sendJson(res, 403, { error: 'untrusted caller' })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      const body = await readBody(req)
      if (body === undefined) {
        sendJson(res, 400, { error: 'expected a small JSON body' })
        return
      }
      const result = await appendReply(settings, body.path, body.id, body.text, body.by)
      sendJson(res, 'error' in result ? 400 : 200, result)
    },
  }), 'doc-annotation: POST /doc-annotation/reply')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/delete',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (rejectionStatus(ctx, req) !== undefined) {
        sendJson(res, 403, { error: 'untrusted caller' })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      const body = await readBody(req)
      if (body === undefined) {
        sendJson(res, 400, { error: 'expected a small JSON body' })
        return
      }
      const result = await removeAnnotations(settings, body.path, body.ids)
      sendJson(res, 'error' in result ? 400 : 200, result)
    },
  }), 'doc-annotation: POST /doc-annotation/delete')

  // A linked workspace bundle cannot resolve DSH's own packages, so the tool
  // definition is written in the registry's raw shape instead of defineTool().
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/read',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'GET only' })
        return
      }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      if (requested === '') {
        sendJson(res, 400, { error: 'path is required' })
        return
      }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) {
        let roots = []
        try {
          const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
          roots = typeof registry?.list === 'function' ? registry.list().map(entry => entry?.directory ?? entry?.path ?? entry?.root ?? '?') : ['(no registry)']
        } catch (error) { roots = [`(error ${String(error?.message ?? error)})`] }
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
        return
      }
      const target = resolved.target
      try {
        const info = await stat(target)
        if (info.size > MAX_READ_BYTES) {
          sendJson(res, 413, { error: `file is ${info.size} bytes; limit is ${MAX_READ_BYTES}` })
          return
        }
        const text = await readFile(target, 'utf8')
        sendJson(res, 200, { text, relative: resolved.relative, target })
      } catch (error) {
        sendJson(res, 404, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/read')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/send',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'POST only' })
        return
      }
      const body = await readBody(req)
      if (body === undefined) {
        sendJson(res, 400, { error: 'expected a small JSON body' })
        return
      }
      const result = await sendDraftAnnotations(ctx, settings, body.session)
      sendJson(res, 'error' in result ? 400 : 200, result)
    },
  }), 'doc-annotation: POST /doc-annotation/send')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/file',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'GET only' })
        return
      }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      if (requested === '') {
        sendJson(res, 400, { error: 'path is required' })
        return
      }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) {
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
        return
      }
      try {
        const info = await stat(resolved.target)
        if (info.size > MAX_SERVE_BYTES) {
          sendJson(res, 413, { error: `file is ${info.size} bytes; limit is ${MAX_SERVE_BYTES}` })
          return
        }
        const bytes = await readFile(resolved.target)
        res.statusCode = 200
        res.setHeader('content-type', mediaTypeOf(resolved.target))
        res.setHeader('content-length', String(bytes.length))
        res.setHeader('cache-control', 'no-store')
        res.setHeader('access-control-allow-origin', '*')
        res.end(bytes)
      } catch (error) {
        sendJson(res, 404, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/file')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/pages',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'GET only' })
        return
      }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      if (requested === '') {
        sendJson(res, 400, { error: 'path is required' })
        return
      }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) {
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
        return
      }
      const extension = extensionOf(resolved.target)
      sendJson(res, 200, {
        format: formatOf(extension),
        extension,
        renderer: formatOf(extension) === 'office' ? 'host' : formatOf(extension) === 'pdf' ? 'client' : 'text',
        relative: resolved.relative,
      })
    },
  }), 'doc-annotation: GET /doc-annotation/pages')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/page',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendPreflight(res)
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'GET only' })
        return
      }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      const page = Math.max(1, Number.parseInt(url.searchParams.get('n') ?? '1', 10) || 1)
      const dpi = Math.min(220, Math.max(72, Number.parseInt(url.searchParams.get('dpi') ?? '110', 10) || 110))
      if (requested === '') {
        sendJson(res, 400, { error: 'path is required' })
        return
      }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) {
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
        return
      }
      const extension = extensionOf(resolved.target)
      if (formatOf(extension) === 'text') {
        sendJson(res, 400, { error: 'text files have no page images; use /doc-annotation/read' })
        return
      }
      try {
        const rendered = await renderPage(ctx, settings, resolved.target, extension, page, dpi)
        res.statusCode = 200
        res.setHeader('content-type', 'image/png')
        res.setHeader('content-length', String(rendered.png.length))
        res.setHeader('x-page-count', String(rendered.pageCount ?? ''))
        res.setHeader('x-missing-fonts', String((rendered.missingFonts ?? []).length))
        res.setHeader('cache-control', 'no-store')
        res.setHeader('access-control-allow-origin', '*')
        res.end(rendered.png)
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error), code: error?.code })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/page')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/log',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') { sendPreflight(res); return }
      if (req.method !== 'POST') { sendJson(res, 405, { error: 'POST only' }); return }
      const body = await readBody(req)
      if (body === undefined) { sendJson(res, 400, { error: 'expected a small JSON body' }); return }
      try {
        const line = `${new Date().toISOString()} ${String(body.message ?? '').slice(0, 4000)}\n`
        const file = join(storeDirectory(settings), 'client-errors.log')
        const previous = await readFile(file, 'utf8').catch(() => '')
        await writeFile(file, (previous + line).slice(-200_000))
        sendJson(res, 200, { ok: true })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: POST /doc-annotation/log')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/tool-check',
    handler: async (req, res) => {
      try {
        const store = await readStore(settings)
        const text = renderList(store.files, undefined)
        const images = await collectCropAttachments(ctx, store.files, undefined)
        sendJson(res, 200, {
          textLength: text.length,
          textHead: text.slice(0, 300),
          imageCount: images.length,
          firstImage: images[0] === undefined ? null : {
            mediaType: images[0].mediaType,
            bytes: images[0].bytes,
          },
        })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/tool-check')

  // Office documents rendered as Markdown so Word equations become real
  // formulas ($...$) instead of pixels: pandoc turns OMML into LaTeX.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/markdown',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') { sendPreflight(res); return }
      if (req.method !== 'GET') { sendJson(res, 405, { error: 'GET only' }); return }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      if (requested === '') { sendJson(res, 400, { error: 'path is required' }); return }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
      try {
        const text = await convertOfficeToMarkdown(settings, resolved.target)
        sendJson(res, 200, { text, relative: resolved.relative })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/markdown')

  // Extracted text for Office documents, so Word files can also be annotated by
  // selecting real words instead of framing a bitmap.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/text',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') { sendPreflight(res); return }
      if (req.method !== 'GET') { sendJson(res, 405, { error: 'GET only' }); return }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      if (requested === '') { sendJson(res, 400, { error: 'path is required' }); return }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
      try {
        const text = await extractDocumentText(ctx, resolved.target)
        sendJson(res, 200, { text, relative: resolved.relative, extension: extensionOf(resolved.target) })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/text')

  // Office documents are converted to PDF so the client can render them with
  // pdf.js: a real text layer means one view where you can both select words
  // and frame a region, which is what users expect.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/pdf',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') { sendPreflight(res); return }
      if (req.method !== 'GET') { sendJson(res, 405, { error: 'GET only' }); return }
      const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
      const requested = url.searchParams.get('path') ?? ''
      if (requested === '') { sendJson(res, 400, { error: 'path is required' }); return }
      const resolved = await resolveDocumentPath(ctx, requested)
      if (resolved === undefined) { sendJson(res, 404, { error: 'not found' }); return }
      const extension = extensionOf(resolved.target)
      if (formatOf(extension) !== 'office') {
        sendJson(res, 400, { error: 'only Office documents are converted; serve native PDFs through /file' })
        return
      }
      try {
        const bytes = await officeAsPdf(ctx, settings, resolved.target, extension)
        res.statusCode = 200
        res.setHeader('content-type', 'application/pdf')
        res.setHeader('content-length', String(bytes.length))
        res.setHeader('cache-control', 'no-store')
        res.setHeader('access-control-allow-origin', '*')
        res.end(bytes)
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/pdf')

  // pdf.js and its worker ship with the plugin so the PDF view works offline.
  for (const asset of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: `/doc-annotation/vendor/${asset}`,
      handler: async (req, res) => {
        if (req.method === 'OPTIONS') { sendPreflight(res); return }
        try {
          const file = join(dirname(fileURLToPath(import.meta.url)), 'vendor', 'pdfjs', asset)
          const bytes = await readFile(decodeURIComponent(file))
          res.statusCode = 200
          res.setHeader('content-type', 'text/javascript; charset=utf-8')
          res.setHeader('content-length', String(bytes.length))
          res.setHeader('cache-control', 'public, max-age=86400')
          res.setHeader('access-control-allow-origin', '*')
          res.end(bytes)
        } catch (error) {
          sendJson(res, 404, { error: String(error?.message ?? error) })
        }
      },
    }), `doc-annotation: GET /doc-annotation/vendor/${asset}`)
  }

  // Markdown and formulas render with the same engines the built-in preview
  // uses, so a manuscript looks identical in the annotated view.
  {
    const vendorRoot = join(dirname(fileURLToPath(import.meta.url)), 'vendor')
    const contentTypes = {
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.woff2': 'font/woff2',
      '.woff': 'font/woff',
      '.ttf': 'font/ttf',
    }
    const serveVendor = async (req, res, relative) => {
      if (req.method === 'OPTIONS') { sendPreflight(res); return }
      try {
        const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
        const suffix = decodeURIComponent(url.pathname.replace(/^\/doc-annotation\/vendor\/[^/]+\/?/, ''))
        const target = join(vendorRoot, relative, suffix)
        if (!target.startsWith(vendorRoot)) { sendJson(res, 403, { error: 'forbidden' }); return }
        const bytes = await readFile(target)
        const ext = (target.match(/\.[a-z0-9]+$/i) ?? [''])[0].toLowerCase()
        res.statusCode = 200
        res.setHeader('content-type', contentTypes[ext] ?? 'application/octet-stream')
        res.setHeader('content-length', String(bytes.length))
        res.setHeader('cache-control', 'public, max-age=86400')
        res.setHeader('access-control-allow-origin', '*')
        res.end(bytes)
      } catch (error) {
        sendJson(res, 404, { error: String(error?.message ?? error) })
      }
    }
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: '/doc-annotation/vendor/katex',
      handler: (req, res) => serveVendor(req, res, 'katex'),
    }), 'doc-annotation: GET /doc-annotation/vendor/katex/*')
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: '/doc-annotation/vendor/markdown-it',
      handler: (req, res) => serveVendor(req, res, 'markdown-it'),
    }), 'doc-annotation: GET /doc-annotation/vendor/markdown-it/*')
  }

  // Raw bytes for images a Markdown file references.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/doc-annotation/raw',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') { sendPreflight(res); return }
      if (req.method !== 'GET') { sendJson(res, 405, { error: 'GET only' }); return }
      try {
        const url = new URL(String(req.url ?? '/'), 'http://dsh.invalid')
        const requested = url.searchParams.get('path') ?? ''
        if (requested === '') { sendJson(res, 400, { error: 'path is required' }); return }
        const resolved = await resolveDocumentPath(ctx, requested)
        const bytes = await readFile(resolved)
        const ext = (resolved.match(/\.[a-z0-9]+$/i) ?? [''])[0].toLowerCase()
        const types = {
          '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
          '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
        }
        res.statusCode = 200
        res.setHeader('content-type', types[ext] ?? 'application/octet-stream')
        res.setHeader('content-length', String(bytes.length))
        res.setHeader('cache-control', 'public, max-age=3600')
        res.setHeader('access-control-allow-origin', '*')
        res.end(bytes)
      } catch (error) {
        sendJson(res, 404, { error: String(error?.message ?? error) })
      }
    },
  }), 'doc-annotation: GET /doc-annotation/raw')

  ctx.effect(() => ctx.on('session/event', (session, event) => {
    if (event?.type !== 'user/message') return
    const blocks = Array.isArray(event.content) ? event.content : []
    const text = blocks.filter(block => block?.type === 'text').map(block => block.text).join('\n')
    if (text === '') return
    // A message that already carries our blocks is the explicit send path:
    // settle what it quotes and stop, so nothing is delivered twice.
    if (text.includes('## User Comment')) {
      void settleQuotedAnnotations(settings, text, 'session-event').catch(() => { /* a later message retries */ })
      return
    }
    if (settings.attachMode !== 'message') return
    // `message` mode: deliver the pending annotations as a follow-up user
    // message. The default (`context`) mode attaches them inside the turn via
    // the pre-step listener below.
    void (async () => {
      try {
        const sessionId = session?.header?.id ?? session?.id
        if (typeof sessionId !== 'string' || sessionId === '') return
        if (session?.header?.origin === 'subagent') return
        const drafts = await collectDrafts(settings)
        if (drafts.length === 0) return
        const controller = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
        if (controller === undefined || typeof controller.prompt !== 'function') return
        const attachment = attachmentText(drafts)
        await controller.prompt({
          sessionId,
          requestId: randomUUID(),
          content: [{ type: 'text', text: attachment }],
          mode: 'queue',
        }, AbortSignal.timeout(15000))
        await logInjection(settings, 'message mode ids=' + drafts.map(row => row.annotation.id).join(','))
        await settleQuotedAnnotations(settings, attachment, 'send-draft')
        await recordDelivery(settings, drafts, 'message', attachment)
      } catch { /* keep them draft; the next user message retries */ }
    })()
  }))
  // Attach pending annotations as context on the step that carries
  // the message being sent. They never become a second chat bubble.
  ctx.effect(() => ctx.on('agent/created', ({ agent }) => {
    if (agent?.session?.header?.origin === 'subagent') return
    const disposer = agent.ctx.on('agent/pre-step', async ({ signal, step }, next) => {
      const decision = await next()
      if (decision.kind === 'reject' || signal.aborted) return decision
      // Only step 1 reliably carries an added message; attaching later made
      // DSH drop it while settle still marked it sent.
      // Delivery rides the composer block (same as the Markdown view), so
      // the pre-step attachment is disabled to avoid delivering twice.
      return decision
      if (step !== 1) return decision
      if (settings.attachMode === 'message') return decision
      if (!Array.isArray(decision.messages)) return decision
      try {
        const drafts = await collectDrafts(settings)
        if (drafts.length === 0) return decision
        const attachment = attachmentText(drafts)
        // Deliver as an extra step message: mutating the user message does not
        // reach the model (it was persisted before this hook runs), so the
        // annotations were marked sent while never arriving.
        const attached = {
          ...decision,
          messages: [...decision.messages, {
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: attachment }],
            source: { kind: 'doc-annotation', form: 'notice', summary: `${drafts.length} 条批注` },
          }],
        }
        await logInjection(settings, 'attach step=' + step + ' ids=' + drafts.map(row => row.annotation.id).join(',') + ' messages=' + decision.messages.length)
        await settleQuotedAnnotations(settings, attachment, 'pre-step')
        await recordDelivery(settings, drafts, 'context', attachment)
        return attached
      } catch {
        // Never break the user's step: an attachment failure degrades to "no
        // attachment" and the annotations stay draft for the next attempt.
        return decision
      }
    }, { prepend: true })
    return () => { disposer() }
  }), 'doc-annotation: attach pending annotations as turn context')

  ctx.effect(() => ctx.tools.register({
    name: 'annotations',
    description:
      'Read and settle the human annotations left on documents in the right sidebar. '
      + 'Use action "list" before revising a draft to see what the user wants changed, then '
      + 'action "resolve" (archives them, so they leave the page). After you reply that an issue is fixed, '
      + 'resolve it in the same turn so the page stays clean; the user can reopen it with 继续讨论. "archive" clears '
      + 'the page while keeping the record, and "reopen" when the discussion continues. "reply" '
      + 'appends your answer to the thread so the discussion stays on the annotation.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'resolve', 'reopen', 'archive', 'reply', 'history'],
          description: 'One of: list, resolve, reopen, archive, reply, history.',
        },
        file: {
          type: 'string',
          description: 'Path of the annotated file as stored; omit to cover every file.',
        },
        status: {
          type: 'string',
          enum: ['draft', 'sent', 'resolved', 'archived', 'stale'],
          description: 'Only list annotations in this state.',
        },
        ids: {
          type: 'string',
          description: 'Comma-separated annotation ids; required by resolve, reopen, archive and reply.',
        },
        text: {
          type: 'string',
          description: 'Reply body, required by the reply action.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          images: { type: 'array' },
        },
        required: ['text'],
      },
      // Region annotations carry a crop; hand it over as an image block so the
      // model looks at the area instead of asking the user to describe it.
      render: (_args, value) => {
        const text = typeof value === 'string' ? value : String(value?.text ?? '')
        const blocks = [{ type: 'text', text }]
        for (const ref of Array.isArray(value?.images) ? value.images : []) {
          blocks.push({ type: 'image', attachment: ref })
        }
        return blocks
      },
    },
    async execute(args) {
      const action = String(args.action ?? '')
      const ids = typeof args.ids === 'string' && args.ids !== ''
        ? args.ids.split(',').map(id => id.trim()).filter(id => id !== '')
        : []
      if (action === 'list') {
        const store = await readStore(settings)
        const files = {}
        const wanted = typeof args.status === 'string' && args.status !== '' ? args.status : undefined
        for (const [path, entry] of Object.entries(store.files)) {
          if (typeof args.file === 'string' && args.file !== '' && path !== args.file) continue
          files[path] = entry
        }
        const text = renderList(files, wanted)
        const images = await collectCropAttachments(ctx, files, wanted)
        return { text, images }
      }
      if (action === 'resolve' || action === 'reopen' || action === 'archive') {
        if (ids.length === 0) return `ids is required for ${action}.`
        // Resolving clears the annotation from the page (archived); reopening it
        // for another round puts it back in the pending set.
        const status = action === 'resolve' ? 'archived' : action === 'archive' ? 'archived' : 'draft'
        const store = await readStore(settings)
        const targets = typeof args.file === 'string' && args.file !== ''
          ? { [args.file]: store.files[args.file] }
          : store.files
        const changed = []
        for (const [path, entry] of Object.entries(targets)) {
          if (entry === undefined) continue
          const hit = (entry.annotations ?? []).filter(annotation => ids.includes(annotation.id))
          if (hit.length === 0) continue
          const result = await setStatus(settings, path, hit.map(annotation => annotation.id), status)
          if ('annotations' in result) changed.push(...result.annotations.map(annotation => `${annotation.id} -> ${annotation.status}`))
        }
        return changed.length === 0 ? 'No annotation matched.' : changed.join('\n')
      }
      if (action === 'reply') {
        if (ids.length === 0) return 'ids is required for reply.'
        const text = typeof args.text === 'string' ? args.text : ''
        if (text.trim() === '') return 'text is required for reply.'
        const store = await readStore(settings)
        const targets = typeof args.file === 'string' && args.file !== ''
          ? { [args.file]: store.files[args.file] }
          : store.files
        let replied = ''
        for (const [path, entry] of Object.entries(targets)) {
          if (entry === undefined) continue
          const hit = (entry.annotations ?? []).find(annotation => annotation.id === ids[0])
          if (hit === undefined) continue
          const result = await appendReply(settings, path, hit.id, text, 'agent')
          if ('annotation' in result) replied = `${hit.id} replied (${(result.annotation.replies ?? []).length} messages)`
        }
        return replied === '' ? 'No annotation matched.' : replied
      }
      if (action === 'history') {
        // Replay log: what was delivered, when, in which mode, and the exact
        // text — enough for another agent to reconstruct a past turn.
        const store = await readStore(settings)
        const deliveries = Array.isArray(store.meta?.deliveries) ? store.meta.deliveries : []
        if (deliveries.length === 0) return 'Nothing has been delivered yet.'
        return deliveries.slice(-10).map(entry => {
          const head = String(entry.text ?? '').split('\n')[0].slice(0, 80)
          return `- ${entry.at} [${entry.mode}] ${entry.count} annotations ${entry.ids.join(',')}\n  ${head}`
        }).join('\n')
      }
      return `Unknown action "${action}"; use list, resolve, reopen, archive, reply, or history.`
    },
  }), 'doc-annotation: annotations tool')
}







































