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
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

/** Cordis function-plugin name. */
export const name = 'doc-annotation'

/** The route carrier and the tool registry. */
export const inject = ['webServer', 'tools']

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
    return { version: 1, files: parsed.files }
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
  await writeFile(temporary, JSON.stringify({ version: 1, files: store.files }, null, 2), 'utf8')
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
function normalizeAnnotation(input, existing, limit) {
  if (!input || typeof input !== 'object') return { error: 'annotation must be an object' }
  const quote = typeof input.quote === 'string' ? input.quote.trim() : ''
  if (quote === '') return { error: 'quote must be a non-empty string' }
  const start = Number.isInteger(input.start) ? input.start : existing?.start
  const end = Number.isInteger(input.end) ? input.end : existing?.end
  if (!Number.isInteger(start) || !Number.isInteger(end) || end < start) {
    return { error: 'start and end must be integers with end >= start' }
  }
  if (limit !== undefined && existing === undefined && limit <= 0) return { error: 'no annotation slots left' }
  const status = STATUSES.includes(input.status) ? input.status : 'draft'
  const now = new Date().toISOString()
  return {
    value: {
      id: typeof input.id === 'string' && input.id !== '' ? input.id : `an_${randomUUID()}`,
      quote,
      note: typeof input.note === 'string' ? input.note : '',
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
      const head = `- [${annotation.status}] ${entry.path}:${annotation.line} ${annotation.id}`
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
async function settleQuotedAnnotations(settings, text) {
  const ids = [...text.matchAll(/## User Comment · (an_[A-Za-z0-9-]+)/g)].map(match => match[1])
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
  return [
    `## User Comment · ${annotation.id}`,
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
  if (drafts.length === 0) return { error: 'nothing to send' }
  const text = drafts.map(row => commentBlock(row.annotation)).join('\n\n')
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
    await settleQuotedAnnotations(settings, text)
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
        sendJson(res, 404, { error: `not found: ${requested}`, roots })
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

  ctx.effect(() => ctx.on('session/event', (session, event) => {
    if (event?.type !== 'user/message') return
    const blocks = Array.isArray(event.content) ? event.content : []
    const text = blocks.filter(block => block?.type === 'text').map(block => block.text).join('\n')
    if (text === '') return
    // A message that already carries our blocks is the explicit send path:
    // settle what it quotes and stop, so nothing is delivered twice.
    if (text.includes('## User Comment')) {
      void settleQuotedAnnotations(settings, text).catch(() => { /* a later message retries */ })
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
        await settleQuotedAnnotations(settings, attachment)
        await recordDelivery(settings, drafts, 'message', attachment)
      } catch { /* keep them draft; the next user message retries */ }
    })()
  }), 'doc-annotation: deliver pending annotations (message mode)')

  // `context` mode (default): the pending annotations join the turn as extra
  // material at its first step, the way Antigravity's comments ride along with
  // the message being sent. They never become a second chat bubble.
  ctx.effect(() => ctx.on('agent/created', ({ agent }) => {
    if (agent?.session?.header?.origin === 'subagent') return
    const disposer = agent.ctx.on('agent/pre-step', async ({ signal, step }, next) => {
      const decision = await next()
      if (decision.kind === 'reject' || signal.aborted) return decision
      if (step !== 1) return decision
      if (settings.attachMode === 'message') return decision
      if (!Array.isArray(decision.messages)) return decision
      try {
        const drafts = await collectDrafts(settings)
        if (drafts.length === 0) return decision
        const attachment = attachmentText(drafts)
        const attached = {
          ...decision,
          messages: [...decision.messages, {
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: attachment }],
            source: { kind: 'doc-annotation', form: 'notice', summary: `${drafts.length} 条批注` },
          }],
        }
        await settleQuotedAnnotations(settings, attachment)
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
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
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
        return renderList(files, wanted)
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










