
/**
 * Browser half of the document-annotation bundle.
 *
 * Registers one extra document renderer (the annotated Markdown view), an
 * `annotations` right-sidebar tab, and a composer dock that reports pending
 * annotations and settles them when the draft is sent.
 *
 * No build step: this file is plain JavaScript with React.createElement.
 */
window.__ModuleLoader__.load({
  id: 'dsh-doc-annotation',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** Bundle identity, shared by every registration below. */
    const PKG = '@local/dsh-doc-annotation-v2'
    /** Renderer id; also the key of its document body slot. */
    const ANNOTATED_ID = `${PKG}/annotated`
    /** The annotations page tab type. */
    const TAB_ID = `${PKG}/annotations`

    /** UI copy (Chinese first; the locale files carry the same strings for the plugin page). */
    /**
     * UI copy. English is the default; Chinese is used only when the DSH UI
     * language or the system locale is Chinese. The label table below is the
     * source for both, so a missing key can never leak an undefined label.
     */
    const ZH = {
      quote: '引用',
      comment: '批注',
      save: '保存',
      cancel: '取消',
      tab: '批注',
      empty: '还没有批注。在 Markdown 预览里选中一段文字即可添加。',
      pending: (n) => `${n} 条批注将随下一条消息发出`,
      view: '查看',
      skip: '本次不带',
      insertOn: '插入批注',
      insertOff: '本次不带',
      insertHintOn: '批注随下一条消息发出',
      insertHintOff: '本次不带：批注保留为草稿',
      showList: '展开列表',
      hideList: '收起列表',
      applyChosen: '应用勾选',
      resolve: '解决',
      unresolve: '取消解决',
      archive: '归档',
      edit: '编辑',
      close: '关闭',
      reply: '回复',
      continueDiscussion: '继续讨论',
      showArchived: '显示已归档',
      groupByFile: '按文件分组',
      hideArchived: '隐藏已归档',
      saveHint: 'Enter 保存 · Shift+Enter 换行',
      replyHint: 'Enter 回复 · Shift+Enter 换行',
      replyPlaceholder: '继续讨论…',
      remove: '删除',
      annotatedView: '批注视图',
      switchHint: '工具栏的视图菜单可切回内置预览。',
      placeholder: '写一句要改什么…',
      statusDraft: '待发',
      statusSent: '已发',
      statusResolved: '已解决',
      statusStale: '原文已变',
      statusArchived: '已归档',
      tlCreated: '创建',
      tlSent: '首次发送',
      tlResolved: '标记解决',
      tlArchived: '归档',
      timeline: '时间线',
      switchFile: '换文件',
      open: '打开',
      openActive: '打开当前预览的文档',
      pathHint: '输入工作区内的文件路径（例如 稿件.md 或 paper/稿件.md），或先在内置预览里打开文件再点「打开当前预览的文档」。',
    }

    const EN = {
      quote: 'Quote',
      comment: 'Comment',
      save: 'Save',
      cancel: 'Cancel',
      tab: 'Annotations',
      empty: 'No annotations yet. Select text in the Markdown preview to add one.',
      pending: (n) => `${n} annotation${n === 1 ? '' : 's'} will go out with the next message`,
      view: 'View',
      skip: 'Not this time',
      insertOn: 'Insert annotations',
      insertOff: 'Not this time',
      insertHintOn: 'Annotations go out with the next message',
      insertHintOff: 'Not this time — annotations stay as drafts',
      showList: 'Show list',
      hideList: 'Hide list',
      applyChosen: 'Apply selection',
      resolve: 'Resolve',
      unresolve: 'Unresolve',
      archive: 'Archive',
      edit: 'Edit',
      close: 'Close',
      reply: 'Reply',
      continueDiscussion: 'Continue discussion',
      showArchived: 'Show archived',
      groupByFile: 'Group by file',
      hideArchived: 'Hide archived',
      saveHint: 'Enter saves · Shift+Enter adds a line',
      replyHint: 'Enter replies · Shift+Enter adds a line',
      replyPlaceholder: 'Continue the discussion…',
      remove: 'Delete',
      annotatedView: 'Annotated view',
      switchHint: 'Switch back to the built-in preview from the view menu in the toolbar.',
      placeholder: 'What should change here…',
      statusDraft: 'draft',
      statusSent: 'sent',
      statusResolved: 'resolved',
      statusStale: 'text changed',
      statusArchived: 'archived',
      tlCreated: 'created',
      tlSent: 'first sent',
      tlResolved: 'resolved',
      tlArchived: 'archived',
      timeline: 'Timeline',
      switchFile: 'Switch file',
      open: 'Open',
      openActive: 'Open the document in the current preview',
      pathHint: 'Type a file path inside the workspace (for example draft.md or paper/draft.md), or open the file in the built-in preview first and use "Open the document in the current preview".',
    }

    /** Chinese only when DSH or the system locale speaks Chinese; English otherwise. */
    function prefersChinese() {
      const html = String(document?.documentElement?.lang ?? '').toLowerCase()
      if (html !== '') return html.startsWith('zh')
      const langs = navigator?.languages ?? [navigator?.language ?? '']
      return langs.some(lang => String(lang).toLowerCase().startsWith('zh'))
    }

    /** Pick the string for the active UI language. */
    const L = (zh, en) => (prefersChinese() ? zh : en)

    // Resolved on every access: a cached flag left parts of the UI in the old
    // language when the host switched while a component was already mounted.
    const T = new Proxy({}, {
      get(_target, key) {
        const dict = prefersChinese() ? ZH : EN
        const value = dict[key] ?? ZH[key]
        return value === undefined ? String(key) : value
      },
    })

    /**
     * Theme-aware palette.
     *
     * Every value prefers a real DSH alias token (the host switches those with
     * its own theme) and falls back to a CSS system color, so the plugin stays
     * readable under both the light and dark host themes instead of pinning a
     * dark surface with inherited dark text.
     */
    const C = {
      text: 'var(--dsw-alias-label-primary, CanvasText)',
      textMuted: 'var(--dsw-alias-label-secondary, GrayText)',
      textFaint: 'var(--dsw-alias-label-tertiary, GrayText)',
      panel: 'var(--dsw-alias-bg-overlay, Canvas)',
      card: 'var(--dsw-alias-card-fill, rgba(127,127,127,0.08))',
      border: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.45))',
      borderSoft: 'var(--dsw-alias-border-l1, rgba(127,127,127,0.25))',
      control: 'var(--dsw-alias-interactive-bg-hover, ButtonFace)',
      code: 'var(--dsw-alias-markdown-code-block, rgba(127,127,127,0.12))',
      inlineCode: 'var(--dsw-alias-markdown-inline-code, rgba(127,127,127,0.18))',
      link: 'var(--dsw-alias-link, LinkText)',
    }

    /** `color-scheme` for our surfaces: follows the host unless configured. */
    let colorScheme = 'light dark'

    /** Root style shared by every one of our views. */
    const rootStyle = () => ({ color: C.text, colorScheme })

    /**
     * Apply the configured surface theme.
     *
     * `auto` keeps `light dark`, so Chromium follows the system preference for
     * native controls while the DSH tokens follow the host theme; the explicit
     * values pin our surfaces when a user wants them independent of the host.
     * @param theme - 'auto', 'light' or 'dark'.
     */
    function applyTheme(theme) {
      colorScheme = theme === 'light' ? 'light' : theme === 'dark' ? 'dark' : 'light dark'
    }

    // ---------------------------------------------------------------- store

    /**
     * Base URL of the Host's HTTP origin.
     *
     * The desktop page runs on the `dsh-app:` scheme, so a relative path would
     * resolve against that scheme instead of the loopback server. The transport
     * globals carry the real HTTP origin.
     */
    function apiBase() {
      const transport = globalThis.__DSH_TRANSPORT__
      const base = transport && typeof transport.streamBaseUrl === 'string' ? transport.streamBaseUrl : ''
      return base.replace(/\/+$/, '')
    }

    /** Module-level cache shared by the renderer, the tab and the dock. */
    const store = {
      files: {},
      lastDelivery: null,
      settings: { clearOnSend: false, defaultView: 'annotated' },
      status: 'idle',
      listeners: new Set(),
      listenersFor(path) {
        const set = new Set()
        for (const entry of this.listeners) {
          // A wildcard emit refreshes every subscriber; a path emit refreshes
          // that path and the wildcard subscribers.
          if (entry.path === '*' || entry.path === path || path === '*') set.add(entry.fn)
        }
        return [...set]
      },
    }
    function emit(path) {
      for (const fn of store.listenersFor(path)) fn()
    }

    function subscribe(path, fn) {
      const entry = { path, fn }
      store.listeners.add(entry)
      return () => store.listeners.delete(entry)
    }

    async function refresh() {
      store.status = 'loading'
      try {
        const response = await fetch(`${apiBase()}/doc-annotation/all`, { credentials: 'omit' })
        if (response.ok) {
          const body = await response.json()
          store.files = body.files ?? {}
          store.lastDelivery = body.meta?.lastDelivery ?? null
          if (body.settings) {
            store.settings = body.settings
            applyTheme(body.settings.theme)
          }
          store.status = 'ready'
        } else {
          store.status = 'error'
        }
      } catch {
        store.status = 'error'
      }
      emit('*')
    }

    async function post(path, payload) {
      const response = await fetch(`${apiBase()}${path}`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (response.ok) return response.json()
      // Keep the server's message: "HTTP 400" alone hides why the call failed.
      const body = await response.json().catch(() => ({}))
      return { ...body, error: body.error ?? `HTTP ${response.status}` }
    }

    /** Annotations recorded for one workspace path. */
    function annotationsFor(path) {
      return store.files[path]?.annotations ?? []
    }

    /** All annotations, flattened with their file path. */
    function allAnnotations() {
      const out = []
      for (const [path, entry] of Object.entries(store.files)) {
        for (const annotation of entry.annotations ?? []) out.push({ path, annotation })
      }
      return out
    }

    // Report uncaught renderer errors to the host log so a failure inside the
    // app window is diagnosable without DevTools.
    if (typeof window !== 'undefined' && window.__docAnnotationLogging !== true) {
      window.__docAnnotationLogging = true
      const report = (message) => {
        try {
          void fetch(`${apiBase()}/doc-annotation/log`, {
            method: 'POST',
            credentials: 'omit',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: String(message).slice(0, 3000) }),
          })
        } catch { /* best effort */ }
      }
      window.addEventListener('error', (event) => report(`window.error ${event.message} @ ${event.filename}:${event.lineno}`))
      window.addEventListener('unhandledrejection', (event) => report(`unhandledrejection ${String(event.reason?.stack ?? event.reason)}`))
    }
    // ------------------------------------------------------------- addresses

    /** Decode the workspace path out of a `dsh-resource://file/session/...` address. */
    function pathOf(address) {
      if (typeof address !== 'string') return ''
      const marker = '/session/'
      const index = address.indexOf(marker)
      if (index < 0) return address
      const rest = address.slice(index + marker.length)
      const slash = rest.indexOf('/')
      const encoded = slash < 0 ? '' : rest.slice(slash + 1)
      try {
        return decodeURIComponent(encoded)
      } catch {
        return encoded
      }
    }

    /** Session id carried by a file address. */
    function sessionOf(address) {
      if (typeof address !== 'string') return ''
      const marker = '/session/'
      const index = address.indexOf(marker)
      if (index < 0) return ''
      const rest = address.slice(index + marker.length)
      const slash = rest.indexOf('/')
      return slash < 0 ? rest : rest.slice(0, slash)
    }

    // ------------------------------------------------------------ rendering

    const MARK_COLORS = {
      draft: { background: 'rgba(250, 204, 21, 0.28)', borderBottom: '2px solid rgba(250, 204, 21, 0.9)' },
      sent: { background: 'rgba(96, 165, 250, 0.22)', borderBottom: '2px solid rgba(96, 165, 250, 0.85)' },
      resolved: { background: 'rgba(74, 222, 128, 0.16)', borderBottom: '2px solid rgba(74, 222, 128, 0.6)' },
      archived: { background: 'rgba(127, 127, 127, 0.16)', borderBottom: '1px dashed rgba(127, 127, 127, 0.7)' },
      stale: { background: 'rgba(248, 113, 113, 0.22)', borderBottom: '2px solid rgba(248, 113, 113, 0.8)' },
    }

    /** Split one text run into plain and highlighted pieces. */
    function renderRun(run, annotations, onOpen, keyPrefix) {
      const start = run.start
      const end = start + run.text.length
      const hits = annotations
        .filter(a => Number.isInteger(a.start) && a.end > start && a.start < end)
        .sort((a, b) => a.start - b.start)
      const pieces = []
      let cursor = 0
      let index = 0
      for (const annotation of hits) {
        const from = Math.max(annotation.start, start) - start
        const to = Math.min(annotation.end, end) - start
        if (to <= cursor) continue
        if (from > cursor) {
          for (const node of inlineWithMath(run.text.slice(cursor, from), start + cursor, `${keyPrefix}-${index++}`)) pieces.push(node)
        }
        const markStart = start + Math.max(from, cursor)
        pieces.push(h('mark', {
          key: `m${index++}`,
          'data-s': markStart,
          'data-e': start + to,
          'data-ann': annotation.id,
          title: annotation.note || T.comment,
          style: Object.assign({ padding: '0 1px', borderRadius: 2, cursor: 'pointer' }, MARK_COLORS[annotation.status] ?? MARK_COLORS.sent),
          onClick: (event) => { event.stopPropagation(); onOpen(annotation, event) },
        }, run.text.slice(Math.max(from, cursor), to),
        h('sup', {
          key: `n${index}`,
          style: { fontSize: 9, opacity: 0.75, marginLeft: 1, userSelect: 'none' },
        }, String(annotation.line ?? ''))))
        cursor = Math.max(cursor, to)
      }
      if (cursor < run.text.length) {
        for (const node of inlineWithMath(run.text.slice(cursor), start + cursor, `${keyPrefix}-${index++}`)) pieces.push(node)
      }
      return pieces.map((piece, i) => React.cloneElement(piece, { key: `${keyPrefix}-${i}` }))
    }

    /** Scan inline Markdown into segments that remember their source offset. */
    function segments(text, base) {
      const out = []
      let i = 0
      const plain = (from, to) => { if (to > from) out.push({ kind: 'run', text: text.slice(from, to), start: base + from }) }
      while (i < text.length) {
        const ch = text[i]
        if (ch === '`') {
          const close = text.indexOf('`', i + 1)
          if (close > i + 1) { out.push({ kind: 'code', text: text.slice(i + 1, close), start: base + i + 1 }); i = close + 1; continue }
        }
        if (text.startsWith('**', i)) {
          const close = text.indexOf('**', i + 2)
          if (close > i + 1) { out.push({ kind: 'strong', children: segments(text.slice(i + 2, close), base + i + 2) }); i = close + 2; continue }
        }
        if (ch === '*') {
          const close = text.indexOf('*', i + 1)
          if (close > i + 1) { out.push({ kind: 'em', children: segments(text.slice(i + 1, close), base + i + 1) }); i = close + 1; continue }
        }
        if (ch === '[') {
          const close = text.indexOf(']', i)
          if (close > i && text[close + 1] === '(') {
            const paren = text.indexOf(')', close)
            if (paren > close) { out.push({ kind: 'link', text: text.slice(i + 1, close), start: base + i + 1 }); i = paren + 1; continue }
          }
        }
        let next = i
        while (next < text.length && '`*['.indexOf(text[next]) < 0) next += 1
        if (next === i) next = i + 1
        plain(i, next)
        i = next
      }
      return out
    }

    /** Render segments, applying highlight runs to plain text. */
    function renderSegments(list, annotations, onOpen, prefix) {
      return list.map((segment, index) => {
        const key = `${prefix}-${index}`
        if (segment.kind === 'run') return h('span', { key }, renderRun(segment, annotations, onOpen, key))
        if (segment.kind === 'strong') return h('strong', { key }, renderSegments(segment.children, annotations, onOpen, key))
        if (segment.kind === 'em') return h('em', { key }, renderSegments(segment.children, annotations, onOpen, key))
        if (segment.kind === 'code') {
          return h('code', {
            key,
            'data-s': segment.start,
            'data-e': segment.start + segment.text.length,
            style: { padding: '1px 4px', borderRadius: 3, background: C.inlineCode, fontSize: '0.92em' },
          }, renderRun({ text: segment.text, start: segment.start }, annotations, onOpen, key))
        }
        return h('span', { key }, renderRun({ text: segment.text, start: segment.start }, annotations, onOpen, key))
      })
    }

    /** Split the source into block-level pieces with their source offsets. */
    function blocksOf(source) {
      const blocks = []
      const lines = source.split('\n')
      let offset = 0
      let i = 0
      while (i < lines.length) {
        const line = lines[i]
        const lineStart = offset
        offset += line.length + 1
        if (line.trim() === '') {
          // Advance past the blank line; `continue` without it loops forever.
          i += 1
          continue
        }
        if (line.startsWith('```')) {
          const start = lineStart
          const body = []
          i += 1
          let bodyStart = offset
          while (i < lines.length && !lines[i].startsWith('```')) {
            body.push(lines[i])
            offset += lines[i].length + 1
            i += 1
          }
          offset += (lines[i]?.length ?? 0) + 1
          i += 1
          blocks.push({ kind: 'code', text: body.join('\n'), start: bodyStart, end: bodyStart + body.join('\n').length })
          continue
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading) {
          blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2], start: lineStart + heading[1].length + 1 })
          i += 1
          continue
        }
        if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
          blocks.push({ kind: 'hr', start: lineStart })
          i += 1
          continue
        }
        const listItem = /^\s*([-*+]|\d+\.)\s+(.*)$/.exec(line)
        if (listItem) {
          const start = lineStart + line.indexOf(listItem[2])
          blocks.push({ kind: 'li', text: listItem[2], start, ordered: /\d/.test(listItem[1]) })
          i += 1
          continue
        }
        const quote = /^>\s?(.*)$/.exec(line)
        if (quote) {
          const start = lineStart + (line.length - quote[1].length)
          const parts = [quote[1]]
          let cursor = start
          i += 1
          while (i < lines.length) {
            const more = /^>\s?(.*)$/.exec(lines[i])
            if (!more) break
            offset += lines[i].length + 1
            parts.push(more[1])
            i += 1
          }
          blocks.push({ kind: 'quote', text: parts.join('\n'), start: cursor })
          continue
        }
        const parts = [line]
        let cursor = lineStart
        i += 1
        while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,6}\s|```|>\s?|[-*+]\s|\d+\.\s)/.test(lines[i])) {
          parts.push(lines[i])
          offset += lines[i].length + 1
          i += 1
        }
        blocks.push({ kind: 'p', text: parts.join('\n'), start: cursor })
      }
      return blocks
    }

    /** Render the document; every text-bearing element carries its source offset. */
    /**
     * Split delimited text into rows of cells that remember their source
     * offsets, so selections inside the rendered table can still be annotated.
     * @param text - raw file text.
     * @param delimiter - field separator.
     */
    function parseDelimited(text, delimiter) {
      const rows = []
      let row = []
      let field = ''
      let fieldStart = 0
      let quoted = false
      const flush = (end) => {
        row.push({ text: field, start: fieldStart, end })
        field = ''
      }
      for (let index = 0; index < text.length; index += 1) {
        const char = text[index]
        if (quoted) {
          if (char === '"') {
            if (text[index + 1] === '"') { field += '"'; index += 1 } else { quoted = false }
          } else {
            field += char
          }
          continue
        }
        if (char === '"') { quoted = true; continue }
        if (char === delimiter) { flush(index); fieldStart = index + 1; continue }
        if (char === '\n') { flush(index); rows.push(row); row = []; fieldStart = index + 1; continue }
        if (char === '\r') continue
        field += char
      }
      if (field !== '' || row.length > 0) { flush(text.length); rows.push(row) }
      return rows
    }

    /** Render delimited text as a table whose cells keep their source offsets. */
    function renderDelimited(text, delimiter) {
      const rows = parseDelimited(text, delimiter)
      if (rows.length === 0) return h('div', { style: { opacity: 0.7 } }, L('（空文件）', '(empty file)'))
      const cell = { padding: '4px 10px', borderBottom: '1px solid ' + C.border, whiteSpace: 'pre-wrap', verticalAlign: 'top' }
      const headStyle = Object.assign({}, cell, { textAlign: 'left', borderBottom: '2px solid ' + C.border, background: C.panel })
      const spanFor = (item, key) => h('span', { key, 'data-s': item.start, 'data-e': item.end }, item.text)
      const headRow = h('tr', null, rows[0].map((item, index) => h('th', { key: 'h' + index, style: headStyle },
        spanFor(item, 'hs' + index))))
      const bodyRows = rows.slice(1).map((line, rowIndex) => h('tr', { key: 'r' + rowIndex },
        line.map((item, columnIndex) => h('td', { key: 'c' + columnIndex, style: cell },
          spanFor(item, 'cs' + rowIndex + '_' + columnIndex)))))
      return h('div', { style: { overflow: 'auto' } },
        h('table', { style: { borderCollapse: 'collapse', fontSize: 13, minWidth: '60%' } },
          h('thead', null, headRow),
          h('tbody', null, bodyRows)))
    }

    /** Greek letters and common symbols used by inline formulas. */
    const MATH_SYMBOLS = {
      alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ',
      eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν',
      xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ',
      chi: 'χ', psi: 'ψ', omega: 'ω',
      Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ',
      Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
      times: '×', cdot: '·', pm: '±', mp: '∓', div: '÷', ast: '∗', star: '⋆',
      le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡',
      sim: '∼', propto: '∝', infty: '∞', partial: '∂', nabla: '∇', to: '→', rightarrow: '→',
      leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', in: '∈', notin: '∉',
      subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅', forall: '∀', exists: '∃',
      sum: '∑', prod: '∏', int: '∫', oint: '∮',
    }

    /** Advance past whitespace. @param state - parser cursor. */
    function mathSkip(state) {
      while (state.i < state.s.length && /\s/.test(state.s[state.i])) state.i += 1
    }

    /**
     * Parse a brace group (or a single atom) into one node.
     * @param state - parser cursor.
     */
    function mathGroup(state) {
      mathSkip(state)
      if (state.s[state.i] === '{') {
        state.i += 1
        return h('mrow', null, mathSeq(state, true))
      }
      const atom = mathAtom(state)
      return atom === null ? h('mrow', null) : atom
    }

    /**
     * Parse a command starting at the backslash.
     * @param state - parser cursor.
     */
    function mathCommand(state) {
      state.i += 1
      const from = state.i
      while (state.i < state.s.length && /[a-zA-Z]/.test(state.s[state.i])) state.i += 1
      const name = state.s.slice(from, state.i)
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const numerator = mathGroup(state)
        const denominator = mathGroup(state)
        return h('mfrac', null, numerator, denominator)
      }
      if (name === 'sqrt') return h('msqrt', null, mathGroup(state))
      if (name === 'text' || name === 'mathrm' || name === 'operatorname') {
        const text = mathGroup(state)
        return h('mtext', null, text)
      }
      if (name === 'left' || name === 'right') {
        mathSkip(state)
        let delimiter = state.s[state.i]
        state.i += 1
        if (delimiter === '\\') { delimiter = state.s[state.i]; state.i += 1 }
        return h('mo', null, delimiter === '.' ? '' : delimiter)
      }
      const symbol = MATH_SYMBOLS[name]
      if (symbol !== undefined) return h('mo', null, symbol)
      return h('mtext', null, name)
    }

    /**
     * Parse one atom: number, identifier, operator or command.
     * @param state - parser cursor.
     */
    function mathAtom(state) {
      mathSkip(state)
      const char = state.s[state.i]
      if (char === undefined) return null
      if (char === '\\') return mathCommand(state)
      if (char === '{') {
        state.i += 1
        return h('mrow', null, mathSeq(state, true))
      }
      if (/[0-9]/.test(char)) {
        const from = state.i
        while (state.i < state.s.length && /[0-9.]/.test(state.s[state.i])) state.i += 1
        return h('mn', null, state.s.slice(from, state.i))
      }
      if (/[a-zA-Z]/.test(char)) {
        state.i += 1
        return h('mi', null, char)
      }
      state.i += 1
      return h('mo', null, char)
    }

    /**
     * Parse a sequence, attaching superscripts and subscripts to the atom
     * before them.
     * @param state - parser cursor.
     * @param untilBrace - stop at the closing brace and consume it.
     */
    function mathSeq(state, untilBrace) {
      const nodes = []
      while (state.i < state.s.length) {
        mathSkip(state)
        const char = state.s[state.i]
        if (char === undefined) break
        if (char === '}') {
          state.i += 1
          if (untilBrace) return nodes
          continue
        }
        if (char === '&') { state.i += 1; continue }
        let atom = mathAtom(state)
        if (atom === null) break
        for (;;) {
          mathSkip(state)
          const next = state.s[state.i]
          if (next !== '^' && next !== '_') break
          state.i += 1
          const argument = mathGroup(state)
          atom = next === '^' ? h('msup', null, atom, argument) : h('msub', null, atom, argument)
        }
        nodes.push(atom)
      }
      return nodes
    }

    /**
     * Render a LaTeX fragment as MathML. Unsupported commands degrade to their
     * literal text, so nothing silently disappears.
     * @param latex - the source between the dollar signs.
     * @param display - display (block) or inline layout.
     */
    function mathNode(latex, display) {
      const state = { s: String(latex ?? ''), i: 0 }
      let nodes = []
      try {
        nodes = mathSeq(state, false)
      } catch {
        nodes = [h('mtext', null, String(latex ?? ''))]
      }
      return h('math', { display: display ? 'block' : 'inline', style: display ? { margin: '10px 0' } : undefined },
        h('mrow', null, nodes))
    }


    /** Delimiters that open and close a formula. */
    const MATH_FENCES = [
      { open: '$$', close: '$$', display: true },
      { open: '\\[', close: '\\]', display: true },
      { open: '\\(', close: '\\)', display: false },
      { open: '$', close: '$', display: false },
    ]

    /**
     * Find the next formula opener at or after `from`.
     * @param text - the run text.
     * @param from - search start.
     */
    function nextMathFence(text, from) {
      for (let index = from; index < text.length; index += 1) {
        for (const fence of MATH_FENCES) {
          if (!text.startsWith(fence.open, index)) continue
          // A backslash-escaped dollar is plain text.
          if (fence.open === '$' && text[index - 1] === '\\') continue
          return { index, fence }
        }
      }
      return null
    }

    /**
     * Split a text run into plain spans and formula nodes, keeping the source
     * offsets on the plain parts so annotations still line up.
     * @param text - the run text.
     * @param base - source offset of the run start.
     * @param keyBase - key prefix for React.
     */
    function inlineWithMath(text, base, keyBase) {
      const nodes = []
      let plain = 0
      let counter = 0
      const pushPlain = (from, to) => {
        if (to <= from) return
        nodes.push(h('span', {
          key: `${keyBase}p${counter++}`,
          'data-s': base + from,
          'data-e': base + to,
        }, text.slice(from, to)))
      }
      let cursor = 0
      while (cursor < text.length) {
        const found = nextMathFence(text, cursor)
        if (found === null) break
        const { index, fence } = found
        const bodyStart = index + fence.open.length
        const close = text.indexOf(fence.close, bodyStart)
        if (close === -1) { cursor = bodyStart; continue }
        const body = text.slice(bodyStart, close)
        if (body.trim() === '') { cursor = close + fence.close.length; continue }
        pushPlain(plain, index)
        nodes.push(h('span', {
          key: `${keyBase}m${counter++}`,
          'data-math': '1',
          'data-s': base + index,
          'data-e': base + close + fence.close.length,
          style: { display: fence.display ? 'block' : 'inline-block', padding: '0 1px' },
        }, mathNode(body, fence.display)))
        cursor = close + fence.close.length
        plain = cursor
      }
      pushPlain(plain, text.length)
      return nodes
    }

    // ---------------------------------------------------- Markdown rendering
    // The annotated view uses the same engines as the built-in preview
    // (markdown-it + KaTeX) instead of a hand-written parser, so formulas,
    // images, tables and inline HTML look the way the manuscript shows them.
    let katexLoading = null
    function katexAssets() {
      if (katexLoading !== null) return katexLoading
      katexLoading = new Promise((resolve, reject) => {
        try {
          if (typeof document === 'undefined') { reject(new Error('no document')); return }
          const base = apiBase() + '/doc-annotation/vendor/katex'
          if (!document.querySelector('link[data-doc-annotation-katex]')) {
            const link = document.createElement('link')
            link.rel = 'stylesheet'
            link.href = base + '/katex.min.css'
            link.setAttribute('data-doc-annotation-katex', '1')
            document.head.appendChild(link)
          }
          if (window.katex) { resolve(window.katex); return }
          const script = document.createElement('script')
          script.src = base + '/katex.min.js'
          script.async = true
          script.onload = () => resolve(window.katex)
          script.onerror = () => reject(new Error('katex failed to load'))
          document.head.appendChild(script)
        } catch (error) { reject(error) }
      })
      return katexLoading
    }

    let markdownItLoading = null
    function loadMarkdownIt() {
      if (markdownItLoading !== null) return markdownItLoading
      markdownItLoading = new Promise((resolve, reject) => {
        try {
          if (typeof document === 'undefined') { reject(new Error('no document')); return }
          if (window.markdownit) { resolve(window.markdownit); return }
          const script = document.createElement('script')
          script.src = apiBase() + '/doc-annotation/vendor/markdown-it/markdown-it.min.js'
          script.async = true
          script.onload = () => resolve(window.markdownit)
          script.onerror = () => reject(new Error('markdown-it failed to load'))
          document.head.appendChild(script)
        } catch (error) { reject(error) }
      })
      return markdownItLoading
    }

    /** True when a delimited body is real LaTeX, not prose a stray dollar ate. */
    function looksLikeFormula(body, display) {
      if (body.trim() === '') return false
      if (body.length > (display ? 4000 : 400)) return false
      if (display ? /\n\s*\n/.test(body) : /\n/.test(body)) return false
      if (/[。！？；]/.test(body) && !/\\text|\\mathrm|\\mbox/.test(body)) return false
      return true
    }

    /** Placeholder that survives Markdown parsing (letters and digits only). */
    function mathPlaceholder(index) {
      return 'DOCMATHZ' + index + 'Z'
    }

    /**
     * Pull formulas out before parsing, so markdown-it never sees a dollar and
     * every formula keeps its exact source range.
     * @param source - the file text.
     * @param katex - the loaded KaTeX namespace.
     */
    function extractFormulas(source, katex) {
      const formulas = []
      const rendered = (latex, display) => {
        try {
          return katex.renderToString(latex, {
            displayMode: display, throwOnError: false, strict: 'ignore', output: 'html', trust: false,
          })
        } catch { return '' }
      }
      let out = ''
      const map = []
      const pushOut = (chunk, sourceOffset) => {
        out += chunk
        for (let k = 0; k < chunk.length; k += 1) map.push(sourceOffset)
      }
      let i = 0
      let fence = false
      const length = source.length
      while (i < length) {
        const atLineStart = i === 0 || source[i - 1] === '\n'
        if (atLineStart && source.startsWith('```', i)) {
          fence = !fence
          pushOut('```', i)
          i += 3
          continue
        }
        if (fence) { pushOut(source[i], i); i += 1; continue }
        const lineEndRaw = source.indexOf('\n', i)
        const lineEnd = lineEndRaw < 0 ? length : lineEndRaw
        const line = source.slice(i, lineEnd)
        const trimmed = line.trim()
        if (atLineStart && trimmed.startsWith('$$')) {
          const start = i
          if (trimmed.length > 4 && trimmed.endsWith('$$')) {
            const body = trimmed.slice(2, -2)
            if (looksLikeFormula(body, true)) {
              const html = rendered(body, true)
              if (html !== '') {
                formulas.push({ html, display: true, start, end: lineEnd })
                pushOut(mathPlaceholder(formulas.length - 1), start)
                i = lineEnd
                continue
              }
            }
          } else if (trimmed === '$$') {
            let cursor = lineEndRaw < 0 ? length : lineEndRaw + 1
            let closingStart = -1
            while (cursor <= length) {
              const nextEol = source.indexOf('\n', cursor)
              const closeEnd = nextEol < 0 ? length : nextEol
              if (source.slice(cursor, closeEnd).trim() === '$$') { closingStart = cursor; break }
              if (nextEol < 0) break
              cursor = nextEol + 1
            }
            if (closingStart >= 0) {
              const body = source.slice(lineEndRaw + 1, closingStart).replace(/\s+$/, '')
              if (looksLikeFormula(body, true)) {
                const html = rendered(body, true)
                if (html !== '') {
                  const closingEnd = (() => {
                    const eol = source.indexOf('\n', closingStart)
                    return eol < 0 ? length : eol
                  })()
                  formulas.push({ html, display: true, start, end: closingEnd })
                  pushOut(mathPlaceholder(formulas.length - 1), start)
                  i = closingEnd
                  continue
                }
              }
            }
          }
        }
        if (source[i] === '$' && source[i - 1] !== '\\') {
          const close = source.indexOf('$', i + 1)
          if (close > i && close < lineEnd) {
            const body = source.slice(i + 1, close)
            if (looksLikeFormula(body, false) && !body.includes('`')) {
              const html = rendered(body, false)
              if (html !== '') {
                formulas.push({ html, display: false, start: i, end: close + 1 })
                pushOut(mathPlaceholder(formulas.length - 1), i)
                i = close + 1
                continue
              }
            }
          }
        }
        pushOut(source[i], i)
        i += 1
      }
      return { text: out, formulas, map }
    }

    const MARKDOWN_CSS = [
      '.doc-annotation-md { font-size: 14px; line-height: 1.85; overflow-wrap: anywhere; word-break: break-word; }',
      '.doc-annotation-md h1, .doc-annotation-md h2, .doc-annotation-md h3, .doc-annotation-md h4, .doc-annotation-md h5, .doc-annotation-md h6 { line-height: 1.35; margin: 22px 0 10px; font-weight: 600; }',
      '.doc-annotation-md h1 { font-size: 26px; } .doc-annotation-md h2 { font-size: 22px; }',
      '.doc-annotation-md h3 { font-size: 19px; } .doc-annotation-md h4 { font-size: 17px; }',
      '.doc-annotation-md p { margin: 10px 0; }',
      '.doc-annotation-md ul, .doc-annotation-md ol { margin: 6px 0; padding-left: 24px; }',
      '.doc-annotation-md li { margin: 3px 0; }',
      '.doc-annotation-md pre { padding: 10px 12px; border-radius: 6px; overflow-x: auto; font-size: 13px; line-height: 1.5; background: rgba(127,127,127,.14); }',
      '.doc-annotation-md code { font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: .92em; }',
      '.doc-annotation-md :not(pre) > code { padding: 1px 4px; border-radius: 3px; background: rgba(127,127,127,.16); }',
      '.doc-annotation-md blockquote { margin: 10px 0; padding-left: 12px; border-left: 3px solid rgba(127,127,127,.35); opacity: .92; }',
      '.doc-annotation-md table { border-collapse: collapse; font-size: 13px; display: block; overflow-x: auto; max-width: 100%; }',
      '.doc-annotation-md th, .doc-annotation-md td { padding: 4px 10px; border-bottom: 1px solid rgba(127,127,127,.25); }',
      '.doc-annotation-md img { max-width: 100%; height: auto; display: block; margin: 12px auto; }',
      '.doc-annotation-md hr { border: none; border-top: 1px solid rgba(127,127,127,.3); margin: 18px 0; }',
      '.doc-annotation-md .md-math-block { margin: 12px 0; max-width: 100%; overflow-x: auto; overflow-y: hidden; }',
      '.doc-annotation-md .md-math-inline { display: inline-block; max-width: 100%; }',
      '.doc-annotation-md .md-math-block .katex-display { margin: 0; }',
      '.doc-annotation-md mark[data-ann] { padding: 0 1px; border-radius: 2px; cursor: pointer; }',
    ].join('\n')

    function ensureMarkdownStyles() {
      if (typeof document === 'undefined') return
      if (document.querySelector('style[data-doc-annotation-md]')) return
      const style = document.createElement('style')
      style.setAttribute('data-doc-annotation-md', '1')
      style.textContent = MARKDOWN_CSS
      document.head.appendChild(style)
    }

    /**
     * Render Markdown with the real engines.
     * @param source - the file text.
     * @param path - workspace-relative path of the file, used for images.
     */
    async function renderMarkdown(source, path) {
      const [markdownit, katex] = await Promise.all([loadMarkdownIt(), katexAssets()])
      ensureMarkdownStyles()
      const md = markdownit({ html: true, linkify: false, breaks: false, typographer: false })
      const directory = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
      md.renderer.rules.image = (tokens, idx) => {
        const token = tokens[idx]
        const src = token.attrGet('src') ?? ''
        const resolved = /^(https?:|data:|dsh-resource:)/i.test(src)
          ? src
          : apiBase() + '/doc-annotation/raw?path=' + encodeURIComponent(directory + src.replace(/^\.\//, ''))
        const title = token.attrGet('title') ?? ''
        const alt = md.utils.escapeHtml(token.content ?? '')
        return '<img src="' + resolved + '" alt="' + alt + '"' + (title ? ' title="' + md.utils.escapeHtml(title) + '"' : '') + '>'
      }
      // Every block remembers the source range it came from; the offset mapper
      // then scans only that slice, so one block can never shift another.
      const extracted = extractFormulas(source, katex)      // Line starts of the text markdown-it actually parses, translated back to
      // source offsets through the extraction map.
      const parsed = extracted.text
      const lineStarts = [0]
      for (let index = 0; index < parsed.length; index += 1) {
        if (parsed[index] === '\n') lineStarts.push(index + 1)
      }
      const sourceOffsetOf = (parsedIndex) => {
        if (parsedIndex >= parsed.length) return source.length
        const mapped = extracted.map[parsedIndex]
        return typeof mapped === 'number' ? mapped : source.length
      }
      const renderToken = md.renderer.renderToken.bind(md.renderer)
      md.renderer.renderToken = (tokens, index, options) => {
        const token = tokens[index]
        if (token.map && token.nesting !== -1) {
          const start = sourceOffsetOf(lineStarts[token.map[0]] ?? 0)
          const endIndex = token.map[1] < lineStarts.length ? lineStarts[token.map[1]] : parsed.length
          let end = sourceOffsetOf(endIndex)
          if (end <= start) {
            // A block that ends where the next begins (a formula placeholder,
            // for example) must still carry a non-empty range.
            end = source.length
          }
          token.attrSet('data-s', String(start))
          token.attrSet('data-e', String(end))
        }
        return renderToken(tokens, index, options)
      }


      let html = md.render(extracted.text)
      for (let index = 0; index < extracted.formulas.length; index += 1) {
        const formula = extracted.formulas[index]
        const placeholder = mathPlaceholder(index)
        const element = formula.display
          ? '<div class="md-math-block" data-ms="' + formula.start + '" data-me="' + formula.end + '">' + formula.html + '</div>'
          : '<span class="md-math-inline" data-ms="' + formula.start + '" data-me="' + formula.end + '">' + formula.html + '</span>'
        html = html.split('<p>' + placeholder + '</p>').join(element)
        html = html.split(placeholder).join(element)
      }
      return html
    }

    /**
     * The text a reader actually sees, paired with each character's offset in
     * the Markdown source. Structure markers, HTML tags, link targets and whole
     * formulas are skipped; code and prose are kept; whitespace collapses to a
     * single space because the DOM never shows the block separators.
     * @param source - the file text.
     */
    function visibleSource(source) {
      const out = []
      let index = 0
      const length = source.length
      const pushChar = (char, offset) => {
        if (char === '\n' || char === '\r' || char === '\t' || char === ' ') {
          if (out.length === 0 || out[out.length - 1].char !== ' ') out.push({ char: ' ', offset })
          return
        }
        out.push({ char, offset })
      }
      const skipTo = (needle, from) => {
        const found = source.indexOf(needle, from)
        return found < 0 ? length : found + needle.length
      }
      while (index < length) {
        const char = source[index]
        const lineStart = index === 0 || source[index - 1] === '\n'
        if (lineStart) {
          const eolIndex = source.indexOf('\n', index)
          const lineEnd = eolIndex < 0 ? length : eolIndex
          const line = source.slice(index, lineEnd)
          const marker = /^(\s*)([-*+]|\d+[.)])\s+/.exec(line)
          if (marker) { index += marker[0].length; continue }
          const heading = /^(\s*)#{1,6}\s+/.exec(line)
          if (heading) { index += heading[0].length; continue }
          const quote = /^(\s*)>\s?/.exec(line)
          if (quote) { index += quote[0].length; continue }
          if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) { index = lineEnd; continue }
        }
        if (source.startsWith('```', index)) { index += 3; continue }
        if (char === '`') { index += 1; continue }
        if (char === '$' && source[index + 1] === '$') {
          const close = source.indexOf('$$', index + 2)
          index = close < 0 ? length : close + 2
          continue
        }
        if (char === '$') {
          const close = source.indexOf('$', index + 1)
          const eol = source.indexOf('\n', index)
          if (close > 0 && (eol < 0 || close < eol)) { index = close + 1; continue }
          index += 1
          continue
        }
        if (char === '<' && /^<[/!]?[a-zA-Z][^>]*>/.test(source.slice(index, index + 200))) {
          index = skipTo('>', index)
          continue
        }
        if (char === '!' && source[index + 1] === '[') {
          const closeBracket = source.indexOf(']', index)
          const openParen = closeBracket >= 0 ? source.indexOf('(', closeBracket) : -1
          if (closeBracket > index && (openParen === closeBracket + 1)) {
            index = skipTo(')', openParen)
            continue
          }
          index += 2
          continue
        }
        if (char === '[') {
          // A link keeps its label and drops the brackets; a literal bracket in
          // HTML content (for example <sup>[L-01]</sup>) stays.
          const eol = source.indexOf('\n', index)
          const lineEnd = eol < 0 ? length : eol
          const label = source.slice(index, lineEnd)
          if (/\[[^\]]*\]\([^)]*\)/.test(label)) { index += 1; continue }
          pushChar(char, index)
          index += 1
          continue
        }
        if (char === ']' && source[index + 1] === '(') { index = skipTo(')', index + 1); continue }
        if (char === '\\') { index += 2; continue }
        if (char === '*' || char === '_' || char === '~') {
          const eol = source.indexOf('\n', index)
          const lineEnd = eol < 0 ? length : eol
          const rest = source.slice(index + 1, lineEnd)
          if (rest.includes(char)) { index += 1; continue }
          pushChar(char, index)
          index += 1
          continue
        }
        if (char === '|') { index += 1; continue }
        pushChar(char, index)
        index += 1
      }
      return out
    }

    /**
     * Visible characters of a LaTeX fragment with their source offsets, used to
     * map the KaTeX output back to the formula source.
     * @param latex - the formula source.
     * @param base - source offset of the fragment start.
     */
    /** Fold glyph variants (∣/|, −/-, ∗/*) so KaTeX text matches LaTeX source. */
    function normalizeGlyph(glyph) {
      if (glyph === '∣' || glyph === '‖' || glyph === '∨' || glyph === '|') return '|'
      if (glyph === '−' || glyph === '–' || glyph === '—' || glyph === '-') return '-'
      if (glyph === '∗' || glyph === '*') return '*'
      if (glyph === '′') return "'"
      return glyph
    }

    /** Glyph characters that carry a visible symbol (no spaces / zero width). */
    function glyphTokensOf(glyph) {
      return Array.from(String(glyph)).filter((ch) => ch.trim() !== '' && !/[\u200b\u200c\u200d\ufe0f]/.test(ch))
    }

    /** Whether a glyph char is layout-only (spaces, zero-width). */
    function isGlyphSpace(ch) {
      return ch.trim() === '' || /[\u200b\u200c\u200d\ufe0f]/.test(ch)
    }

    /**
     * All occurrences of a glyph sequence inside one formula, as
     * [{ node, index }] lists in DOM order. Used to highlight exactly the
     * occurrence the user selected (the second K_k, not the first).
     */
    function collectGlyphMatches(mathNode, tokens) {
      if (tokens.length === 0) return []
      const walker = document.createTreeWalker(mathNode, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => (node.parentElement?.closest?.('.katex-mathml') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      })
      const chars = []
      let node = walker.nextNode()
      while (node) {
        const value = Array.from(node.nodeValue ?? '')
        for (let index = 0; index < value.length; index += 1) chars.push({ node, index, char: value[index] })
        node = walker.nextNode()
      }
      const matches = []
      let cursor = 0
      while (cursor < chars.length) {
        const parts = []
        let tokenIndex = 0
        let scan = cursor
        while (scan < chars.length && tokenIndex < tokens.length) {
          const entry = chars[scan]
          if (isGlyphSpace(entry.char)) { scan += 1; continue }
          if (normalizeGlyph(entry.char) === normalizeGlyph(tokens[tokenIndex])) {
            parts.push(entry)
            tokenIndex += 1
          }
          scan += 1
        }
        if (tokenIndex === tokens.length) {
          matches.push(parts)
          cursor = scan
        } else {
          cursor += 1
        }
      }
      return matches
    }

    function latexVisible(latex, base) {
      const COMMANDS = {
        rho: 'ρ', pi: 'π', sigma: 'σ', mu: 'μ', phi: 'φ', varphi: 'φ', Phi: 'Φ',
        geq: '≥', leq: '≤', geqslant: '≥', leqslant: '≤', neq: '≠', ne: '≠',
        div: '÷', ast: '∗', star: '⋆', circ: '∘', bullet: '•', sim: '∼', simeq: '≃',
        cong: '≅', propto: '∝', ldots: '…', cdots: '⋯', dots: '…', vert: '|', Vert: '|', mid: '|',
        Rho: 'Ρ', Lambda: 'Λ', Sigma: 'Σ', Pi: 'Π', Theta: 'Θ', langle: '⟨', rangle: '⟩',
        subset: '⊂', supset: '⊃', in: '∈', notin: '∉', forall: '∀', exists: '∃',

        psi: 'ψ', Psi: 'Ψ', kappa: 'κ', varepsilon: 'ε', epsilon: 'ε', lambda: 'λ',
        alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', tau: 'τ',
        theta: 'θ', omega: 'ω', Omega: 'Ω', infty: '∞', partial: '∂', nabla: '∇',
        pm: '±', mp: '∓', times: '×', cdot: '·', to: '→', rightarrow: '→',
        leftarrow: '←', le: '≤', ge: '≥', approx: '≈', equiv: '≡', ne: '≠',
        sum: '∑', int: '∫', prod: '∏', sqrt: '√', quad: ' ', qquad: ' ',
        left: '', right: '', big: '', Big: '', bigg: '', Bigg: '',
        dot: '', ddot: '', hat: '', bar: '', text: '', mathrm: '', mathbf: '',
        frac: '', dfrac: '', tfrac: '', tag: '', label: '', nonumber: '',
      }
      const out = []
      let index = 0
      while (index < latex.length) {
        const char = latex[index]
        if (char === '\\') {
          index += 1
          let name = ''
          while (index < latex.length && /[A-Za-z]/.test(latex[index])) { name += latex[index]; index += 1 }
          if (name !== '' && Object.prototype.hasOwnProperty.call(COMMANDS, name)) {
            const glyph = COMMANDS[name]
            if (glyph !== '') out.push({ char: glyph, offset: base + index - name.length - 1 })
          }
          continue
        }
        if (char === '$' || char === '{' || char === '}' || char === '_' || char === '^' || char === '&') { index += 1; continue }
        if (/\s/.test(char)) { index += 1; continue }
        out.push({ char, offset: base + index })
        index += 1
      }
      return out
    }

    /**
     * Wrap each text node with its source offsets and paint annotated ranges.
     *
     * Mapping is per block: every rendered block carries the source range it
     * came from, and only that slice is scanned for the block's text. A drift in
     * one block can therefore never shift the offsets of a later block.
     * @param container - the rendered Markdown root.
     * @param source - the file text.
     * @param annotations - ranges to highlight.
     * @param onOpen - click handler for a highlight.
     */
    function decorateMarkdown(container, source, annotations, onOpen, onDismiss) {
      const insideMath = (node) => {
        let element = node.parentElement
        while (element && element !== container) {
          if (element.classList && (element.classList.contains('katex') || element.classList.contains('md-math-block') || element.classList.contains('md-math-inline'))) return true
          element = element.parentElement
        }
        return false
      }
      const blockOf = (node) => {
        let element = node.parentElement
        while (element && element !== container) {
          if (element.hasAttribute && element.hasAttribute('data-s')) return element
          element = element.parentElement
        }
        return null
      }
      const visibleByBlock = new Map()
      // Visible characters of a block with their exact source offsets: taken
      // from the annotation parser's own segments (which carry offsets), with
      // the formula ranges removed. Nothing is guessed by character matching.
      const flattenSegments = (list, out) => {
        for (const segment of list) {
          if (segment.kind === 'strong' || segment.kind === 'em') { flattenSegments(segment.children ?? [], out); continue }
          if (segment.kind === 'run' || segment.kind === 'code' || segment.kind === 'link') {
            const chars = Array.from(segment.text ?? '')
            for (let index = 0; index < chars.length; index += 1) out.push({ char: chars[index], offset: segment.start + index })
          }
        }
        return out
      }
      const visibleFor = (block) => {
        if (visibleByBlock.has(block)) return visibleByBlock.get(block)
        const start = Number(block.getAttribute('data-s'))
        const end = Number(block.getAttribute('data-e'))
        const slice = source.slice(start, end)
        const mathRanges = Array.from(block.querySelectorAll('[data-ms][data-me]')).map((node) => ({
          from: Number(node.getAttribute('data-ms')),
          to: Number(node.getAttribute('data-me')),
        }))
        const raw = flattenSegments(segments(slice, start), [])
        const visible = raw
          .filter((entry) => !mathRanges.some((range) => entry.offset >= range.from && entry.offset < range.to))
          .map((entry) => (entry.char === '\n' || entry.char === '\r' || entry.char === '\t' ? { char: ' ', offset: entry.offset } : entry))
        visibleByBlock.set(block, visible)
        return visible
      }
      // Map every text run in DOM order, advancing past each formula's source
      // range so the prose after a formula keeps its true offsets.
      const blocks = Array.from(container.querySelectorAll('[data-s][data-e]'))
        .filter((element) => element.parentElement !== null && element.parentElement.closest('[data-s][data-e]') === null)
      for (const block of blocks) {
        const visible = visibleFor(block)
        let pointer = 0
        const advanceTo = (offset) => {
          while (pointer < visible.length && visible[pointer].offset < offset) pointer += 1
        }
        const mapText = (textNode) => {
          const chars = Array.from(textNode.nodeValue ?? '')
          if (chars.length === 0) return
          const offsets = []
          for (const char of chars) {
            const from = pointer
            let guard = 0
            while (pointer < visible.length && visible[pointer].char !== char && guard < 24) { pointer += 1; guard += 1 }
            if (pointer < visible.length && visible[pointer].char === char) {
              offsets.push(visible[pointer].offset)
              pointer += 1
            } else {
              pointer = from
              offsets.push(visible[from] !== undefined ? visible[from].offset : Number(block.getAttribute('data-e')))
            }
          }
          textOffsetMaps.set(textNode, offsets)
        }
        const walk = (element) => {
          for (const child of Array.from(element.childNodes)) {
            if (child.nodeType === 1) {
              if (child.hasAttribute && child.hasAttribute('data-ms')) {
                advanceTo(Number(child.getAttribute('data-me')))
                continue
              }
              if (child.classList && child.classList.contains('katex')) continue
              walk(child)
            } else if (child.nodeType === 3) {
              mapText(child)
            }
          }
        }
        walk(block)
      }
      // Formula interiors: map KaTeX text against the formula's own source so a
      // selection inside a formula gets a partial range instead of the whole.
      for (const mathNode of Array.from(container.querySelectorAll('[data-ms][data-me]'))) {
        const ms = Number(mathNode.getAttribute('data-ms'))
        const me = Number(mathNode.getAttribute('data-me'))
        if (!Number.isFinite(ms) || !Number.isFinite(me) || me <= ms) continue
        const visibleMath = latexVisible(source.slice(ms, me), ms)
        let pointer = 0
        const mathWalker = document.createTreeWalker(mathNode, NodeFilter.SHOW_TEXT, {
          acceptNode: (textNode) => (textNode.parentElement?.closest?.('.katex-mathml') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
        })
        let mathText = mathWalker.nextNode()
        while (mathText) {
          const chars = Array.from(mathText.nodeValue ?? '')
          if (chars.length > 0) {
            const offsets = []
            for (const char of chars) {
              // Zero-width glyphs carry no source position: keep the cursor put.
              if (char === '\u200b' || char === '\u200c' || char === '\u200d' || char === '\ufe0f') {
                offsets.push(pointer < visibleMath.length ? visibleMath[pointer].offset : me)
                continue
              }
              const wanted = normalizeGlyph(char)
              let found = pointer
              while (found < visibleMath.length && normalizeGlyph(visibleMath[found].char) !== wanted) found += 1
              if (found < visibleMath.length) {
                offsets.push(visibleMath[found].offset)
                pointer = found + 1
              } else {
                // Do not run the cursor to the end: a single unmatched glyph must
                // not misplace everything after it.
                offsets.push(pointer < visibleMath.length ? visibleMath[pointer].offset : me)
              }
            }
            textOffsetMaps.set(mathText, offsets)
          }
          mathText = mathWalker.nextNode()
        }
      }

      const paint = (textNode, from, to, annotation) => {
        const map = textOffsetMaps.get(textNode)
        if (!map) return
        const chars = Array.from(textNode.nodeValue ?? '')
        let localFrom = -1
        let localTo = -1
        for (let index = 0; index < map.length; index += 1) {
          const offset = map[index]
          if (offset >= from && offset < to) {
            if (localFrom < 0) localFrom = index
            localTo = index + 1
          }
        }
        if (localFrom < 0 || localTo <= localFrom) return
        const head = chars.slice(0, localFrom).join('')
        const body = chars.slice(localFrom, localTo).join('')
        const tail = chars.slice(localTo).join('')
        const parent = textNode.parentNode
        if (!parent) return
        const mark = document.createElement('mark')
        mark.setAttribute('data-ann', String(annotation.id))
        mark.setAttribute('data-s', String(from))
        mark.setAttribute('data-e', String(to))
        if (annotation.note) mark.title = annotation.note
        const colors = MARK_COLORS[annotation.status] ?? MARK_COLORS.draft
        mark.style.background = colors.background
        mark.style.borderBottom = colors.borderBottom
        mark.textContent = body
        textOffsetMaps.set(mark.firstChild, map.slice(localFrom, localTo))
        const fragment = document.createDocumentFragment()
        if (head !== '') {
          const before = document.createTextNode(head)
          textOffsetMaps.set(before, map.slice(0, localFrom))
          fragment.appendChild(before)
        }
        fragment.appendChild(mark)
        if (tail !== '') {
          const after = document.createTextNode(tail)
          textOffsetMaps.set(after, map.slice(localTo))
          fragment.appendChild(after)
        }
        parent.replaceChild(fragment, textNode)
      }
      // Trust the saved quote over a mapping that disagrees with it: old
      // annotations were written by earlier builds and their offsets may drift.
      const resolved = annotations.map((annotation) => {
        const quote = String(annotation.quote ?? '')
        if (quote === '') return annotation
        if (Number.isInteger(annotation.start) && Number.isInteger(annotation.end) && source.slice(annotation.start, annotation.end) === quote) return annotation
        let found = source.indexOf(quote)
        if (found < 0) found = source.indexOf(quote.trim())
        if (found < 0) return annotation
        if (Number.isInteger(annotation.start)) {
          let best = found
          let cursor = found
          for (let guard = 0; guard < 200; guard += 1) {
            const next = source.indexOf(quote, cursor + 1)
            if (next < 0) break
            if (Math.abs(next - annotation.start) < Math.abs(best - annotation.start)) best = next
            cursor = next
            if (next > annotation.start + 4000) break
          }
          found = best
        }
        return { ...annotation, start: found, end: found + quote.length }
      })

      for (const annotation of annotations) {
        if (String(annotation.prefix ?? '').trim() !== '') continue
        if (!Number.isInteger(annotation.start) || !Number.isInteger(annotation.end)) continue
        const current = []
        const reader = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null)
        let current2 = reader.nextNode()
        while (current2) {
          if (textOffsetMaps.has(current2)) current.push(current2)
          current2 = reader.nextNode()
        }
        for (const textNode of current) paint(textNode, annotation.start, annotation.end, annotation)
      }
      const byId = new Map(annotations.map((annotation) => [String(annotation.id), annotation]))
      // A whole formula can be annotated too: paint the KaTeX element itself.
      for (const annotation of resolved) {
        if (String(annotation.prefix ?? '').trim() !== '') continue
        if (!Number.isInteger(annotation.start) || !Number.isInteger(annotation.end)) continue
        for (const mathNode of Array.from(container.querySelectorAll('[data-ms][data-me]'))) {
          const ms = Number(mathNode.getAttribute('data-ms'))
          const me = Number(mathNode.getAttribute('data-me'))
          if (annotation.start > ms || annotation.end < me) continue
          if (mathNode.querySelector('mark[data-ann="' + String(annotation.id) + '"]') !== null) continue
          const colors = MARK_COLORS[annotation.status] ?? MARK_COLORS.draft
          mathNode.setAttribute('data-ann', String(annotation.id))
          mathNode.style.background = colors.background
          mathNode.style.borderRadius = '3px'
          mathNode.style.cursor = 'pointer'
          if (annotation.note) mathNode.title = annotation.note
        }
      }
      // Wrap a character range inside one text node (used by the quote fallback).
      const paintAt = (textNode, localFrom, localTo, annotation) => {
        const chars = Array.from(textNode.nodeValue ?? '')
        if (localFrom < 0 || localTo > chars.length || localTo <= localFrom) return
        const parent = textNode.parentNode
        if (!parent) return
        const mark = document.createElement('mark')
        mark.setAttribute('data-ann', String(annotation.id))
        mark.setAttribute('data-s', String(annotation.start))
        mark.setAttribute('data-e', String(annotation.end))
        if (annotation.note) mark.title = annotation.note
        const colors = MARK_COLORS[annotation.status] ?? MARK_COLORS.draft
        mark.style.background = colors.background
        mark.style.borderBottom = colors.borderBottom
        mark.textContent = chars.slice(localFrom, localTo).join('')
        const head = chars.slice(0, localFrom).join('')
        const tail = chars.slice(localTo).join('')
        const fragment = document.createDocumentFragment()
        if (head !== '') fragment.appendChild(document.createTextNode(head))
        fragment.appendChild(mark)
        if (tail !== '') fragment.appendChild(document.createTextNode(tail))
        parent.replaceChild(fragment, textNode)
      }

      // If the mapped offsets did not touch any run, trust the annotation's own
      // quote and wrap it where the rendered text actually shows it.
      for (const annotation of resolved) {
        if (String(annotation.prefix ?? '').trim() !== '') continue
        if (!Number.isInteger(annotation.start) || !Number.isInteger(annotation.end)) continue
        if (container.querySelector('mark[data-ann="' + String(annotation.id) + '"]') !== null) continue
        const quote = String(annotation.quote ?? '').trim()
        if (quote === '') continue
        const finder = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null)
        let found = finder.nextNode()
        while (found) {
          const value = found.nodeValue ?? ''
          const at = value.indexOf(quote)
          if (at >= 0 && !insideMath(found)) {
            paintAt(found, at, at + quote.length, annotation)
            break
          }
          found = finder.nextNode()
        }
      }
      // Formula-glyph annotations: the range is the whole formula, the prefix
      // holds the selected glyphs and the suffix the occurrence index, so the
      // second K_k highlights the second K_k rather than the first.
      for (const annotation of resolved) {
        const glyph = String(annotation.prefix ?? '').trim()
        if (glyph === '') continue
        const tokens = glyphTokensOf(glyph)
        if (tokens.length === 0) continue
        const mathNode = Array.from(container.querySelectorAll('[data-ms][data-me]')).find((node) => (
          Number(node.getAttribute('data-ms')) === annotation.start
          && Number(node.getAttribute('data-me')) === annotation.end
        ))
        if (!mathNode) continue
        const matches = collectGlyphMatches(mathNode, tokens)
        if (matches.length === 0) continue
        const rawOrdinal = Number(annotation.suffix)
        const ordinal = Number.isInteger(rawOrdinal) && rawOrdinal >= 0 ? Math.min(rawOrdinal, matches.length - 1) : 0
        const parts = matches[ordinal]
        const byNode = new Map()
        for (const part of parts) {
          const current = byNode.get(part.node)
          if (current === undefined) byNode.set(part.node, { from: part.index, to: part.index + 1 })
          else current.to = part.index + 1
        }
        for (const [node, span] of byNode) paintAt(node, span.from, span.to, annotation)
      }

      container.onmousedown = (event) => {
        if (event.target?.closest?.('mark[data-ann]')) return
        if (typeof onDismiss === 'function') onDismiss()
      }
      container.onclick = (event) => {
        // A drag that ends on a highlight must select text, not open the panel.
        const selectionText = String(window.getSelection?.()?.toString() ?? '').trim()
        if (selectionText !== '') return
        const mark = event.target?.closest?.('mark[data-ann]')
        if (!mark) {
          if (typeof onDismiss === 'function') onDismiss()
          return
        }
        event.stopPropagation()
        const annotation = byId.get(mark.getAttribute('data-ann'))
        if (annotation) onOpen(annotation, event)
      }
    }


    function renderDocument(source, annotations, onOpen) {
      return blocksOf(source).map((block, index) => {
        const key = `b${index}`
        if (block.kind === 'hr') return h('hr', { key, style: { border: 'none', borderTop: '1px solid ' + C.borderSoft, margin: '18px 0' } })
        if (block.kind === 'code') {
          return h('pre', {
            key,
            'data-s': block.start,
            'data-e': block.end,
            style: { background: C.code, padding: '10px 12px', borderRadius: 6, overflowX: 'auto', fontSize: 13, lineHeight: 1.5 },
          }, h('code', null, renderRun({ text: block.text, start: block.start }, annotations, onOpen, key)))
        }
        if (block.kind === 'heading') {
          const size = [26, 22, 19, 17, 16, 15][Math.min(block.level, 6) - 1]
          return h(`h${Math.min(block.level, 6)}`, {
            key,
            style: { fontSize: size, lineHeight: 1.35, margin: '22px 0 10px', fontWeight: 600 },
          }, renderSegments(segments(block.text, block.start), annotations, onOpen, key))
        }
        if (block.kind === 'li') {
          return h('div', {
            key,
            style: { display: 'flex', gap: 8, margin: '4px 0', paddingLeft: 6 },
          }, h('span', { style: { opacity: 0.6, minWidth: 14 } }, block.ordered ? '•' : '•'),
          h('div', { style: { flex: 1 } }, renderSegments(segments(block.text, block.start), annotations, onOpen, key)))
        }
        if (block.kind === 'quote') {
          return h('blockquote', {
            key,
            style: { margin: '10px 0', paddingLeft: 12, borderLeft: '3px solid ' + C.border, opacity: 0.92 },
          }, renderSegments(segments(block.text, block.start), annotations, onOpen, key))
        }
        return h('p', {
          key,
          style: { margin: '10px 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' },
        }, renderSegments(segments(block.text, block.start), annotations, onOpen, key))
      })
    }

    // ------------------------------------------------------- offset reading

    /** Per-character source offsets for a rendered text node. */
    const textOffsetMaps = new WeakMap()

    /** Source offset for a DOM point inside an offset-carrying element. */
    window.__DA_OFFSET_AT = (node, offset) => offsetAt(node, offset)
    function offsetAt(node, offset) {
      if (node && node.nodeType === 3) {
        const map = textOffsetMaps.get(node)
        if (map) {
          if (offset >= map.length) return map.length === 0 ? null : map[map.length - 1] + 1
          return map[offset]
        }
      }
      let element = node && node.nodeType === 3 ? node.parentElement : node
      let guard = 0
      while (element && guard < 40) {
        guard += 1
        const start = element.getAttribute?.('data-s')
        if (start !== null && start !== undefined) return Number(start) + offset
        element = element.parentElement
      }
      return null
    }

    // ------------------------------------------------------------- renderer

    /** Decode file bytes, tolerating invalid UTF-8. */
    function decodeText(data) {
      try { return new TextDecoder('utf-8').decode(data) } catch { return '' }
    }

    /** Settle a promise within a deadline, rejecting on timeout. */
    function within(promise, ms) {
      return Promise.race([
        promise,
        new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error(L(`读取超时（${ms}ms）`, `read timed out (${ms}ms)`))), ms); if (timer.unref) timer.unref() }),
      ])
    }

    /**
     * Page-based view for formats the Markdown renderer cannot show (PDF is
     * rendered by the browser's own viewer through `client`; Office files come
     * back as host-rendered page images). Annotations here anchor to a page and
     * a normalized rectangle instead of character offsets.
     */
    /**
     * PDF view. pdf.js renders each page to a canvas and builds a text layer, so
     * both rectangle framing and text selection work; both anchor to the page.
     */
    function PdfPane(props) {
      const path = props.path
      const [status, setStatus] = useState({ state: 'loading', error: '', count: 0 })
      const [pages, setPages] = useState([1])
      // Annotations can live on pages that are not rendered yet: load up to
      // the farthest annotated page so its box is visible.
      useEffect(() => {
        const farthest = props.annotations.reduce((max, annotation) => Math.max(max, Number(annotation.page) || 1), 1)
        setPages((current) => (current[current.length - 1] >= farthest ? current : Array.from({ length: farthest }, (_, index) => index + 1)))
      }, [props.annotations.length])
      const [draft, setDraft] = useState(null)
      const [composing, setComposing] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const viewer = useRef(null)
      const pdfjsModule = useRef(null)
      const boxes = props.annotations.filter(annotation => annotation.kind === 'region' && annotation.status !== 'archived')
      const dragRef = useRef(null)
      const swallowClick = useRef(false)

      useEffect(() => {
        let cancelled = false
        void (async () => {
          try {
            const pdfjs = await import(`${apiBase()}/doc-annotation/vendor/pdf.min.mjs`)
            pdfjs.GlobalWorkerOptions.workerSrc = `${apiBase()}/doc-annotation/vendor/pdf.worker.min.mjs`
            const sourceUrl = props.pdfUrl ?? `${apiBase()}/doc-annotation/file?path=${encodeURIComponent(path)}`
            const doc = await pdfjs.getDocument({ url: sourceUrl }).promise
            viewer.current = doc
            setStatus({ state: 'ready', error: '', count: doc.numPages })
          } catch (problem) {
            if (!cancelled) setStatus({ state: 'failed', error: String(problem?.message ?? problem), count: 0 })
          }
        })()
        return () => { cancelled = true }
      }, [path])

      useEffect(() => {
        if (status.state !== 'ready') return undefined
        let cancelled = false
        const doc = viewer.current
        if (!doc) return undefined
        void (async () => {
          for (const pageNumber of pages) {
            const canvas = document.querySelector(`[data-pdf-canvas="${pageNumber}"]`)
            const layer = document.querySelector(`[data-pdf-text="${pageNumber}"]`)
            if (!canvas || !layer) continue
            // Canvas is expensive: render it once. The text layer must be
            // rebuilt whenever it is empty, otherwise a re-render leaves the
            // page textless and nothing can be selected.
            const needsCanvas = canvas.dataset.rendered !== '1'
            const needsLayer = layer.childElementCount === 0
            if (!needsCanvas && !needsLayer) continue
            try {
              const page = await doc.getPage(pageNumber)
              const dpr = window.devicePixelRatio || 1
              const viewport = page.getViewport({ scale: 1.4 * dpr })
              if (needsCanvas) {
                const context = canvas.getContext('2d')
                if (!context || cancelled) continue
                canvas.width = Math.floor(viewport.width)
                canvas.height = Math.floor(viewport.height)
                canvas.dataset.rendered = '1'
                canvas.style.width = '100%'
                // Pin the CSS aspect ratio: with height:auto the box can resolve
                // to the bitmap height (dpr-scaled), making the page twice as tall
                // as the picture, which shifts every normalized coordinate.
                canvas.style.aspectRatio = viewport.width + ' / ' + viewport.height
                canvas.style.height = 'auto'
                await page.render({ canvasContext: context, viewport }).promise
                if (cancelled) continue
              }
              const content = await page.getTextContent()
              layer.innerHTML = ""
              // Use pdf.js own text layer: it applies the official transform
              // math, so spans land exactly on the rendered glyphs.
              const textViewport = page.getViewport({ scale: 1.4 })
              const cssScale = canvas.clientWidth > 0 ? canvas.clientWidth / textViewport.width : 1
              layer.style.position = 'absolute'
              layer.style.inset = '0'
              layer.style.width = textViewport.width + 'px'
              layer.style.height = textViewport.height + 'px'
              layer.style.transformOrigin = '0 0'
              layer.style.transform = 'scale(' + cssScale + ')'
              layer.style.lineHeight = '1'
              layer.style.overflow = 'hidden'
              layer.style.pointerEvents = 'auto'
              layer.style.userSelect = 'text'
              // This pdf.js build ships no TextLayer export, so lay the spans out
              // with the documented transform: tx is already top-down, and the
              // span width is item.width scaled by the viewport only.
              for (const item of content.items) {
                if (typeof item.str !== 'string' || item.str === '') continue
                const transform = pdfjsTransform(textViewport, item.transform)
                if (transform === null) continue
                const span = document.createElement('span')
                span.textContent = item.str
                span.style.position = 'absolute'
                span.style.left = transform.left + 'px'
                span.style.top = transform.top + 'px'
                span.style.fontSize = transform.fontSize + 'px'
                span.style.color = 'transparent'
                span.style.whiteSpace = 'pre'
                span.style.transformOrigin = '0 0'
                span.style.cursor = 'text'
                span.style.pointerEvents = 'auto'
                span.style.userSelect = 'text'
                const width = Math.abs(item.width ?? 0) * (transform.unit ?? 1)
                if (width > 0) span.style.width = width + 'px'
                span.style.height = (transform.fontSize * 1.2) + 'px'
                layer.appendChild(span)
              }
            } catch { /* one page failing should not break the rest */ }
              const built = layer.querySelectorAll('span')
              const first = built.length > 0 ? built[0].getBoundingClientRect() : null
          }
        })()
        return () => { cancelled = true }
      }, [status.state, pages])
      const dragOnText = useRef(false)
      const pageSelection = useRef(null)
      useEffect(() => {
        props.registerCompose?.((selection) => {
          const chosen = selection ?? pageSelection.current
          if (chosen === null) return
          setDraft({ ...chosen, dragging: false, note: '', quote: chosen.quote ?? '' })
          setComposing(true)
          setComposing(true)
        })
      }, [])

      const onPointerDown = (page) => (event) => {
        // A new gesture starts clean: the trailing click of the previous one
        // has already been swallowed by its own handler.
        swallowClick.current = false
        // Pressing inside the composer bubble must not start a page drag:
        // the zero-size drag would clear the draft on pointerup.
        if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-annotation-bubble]') !== null) return
        const host = event.currentTarget
        const bounds = host.getBoundingClientRect()
        const originX = (event.clientX - bounds.left) / bounds.width
        const originY = (event.clientY - bounds.top) / bounds.height
        props.onClose?.()
        // Use the element under the cursor: over a text span the browser starts
        // selecting words, anywhere else the gesture is a region frame.
        const under = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(event.clientX, event.clientY) : null
        // Alt forces a frame even when the press lands on text: dragging over
        // words otherwise always starts a selection instead.
        const startedOnText = !event.altKey && under !== null && typeof under.closest === 'function' && under.closest('[data-pdf-text] span') !== null
        dragOnText.current = startedOnText
        if (startedOnText) {
          // Text drags must not draw a region preview: the browser is
          // selecting words, not framing a box.
          dragRef.current = { ox: originX, oy: originY }
          setDraft(null)
          return
        }
        dragRef.current = { ox: originX, oy: originY }
        const live = window.getSelection()
        if (live && live.removeAllRanges) live.removeAllRanges()
        setDraft({ page, x: originX, y: originY, w: 0, h: 0, originX, originY, dragging: true, quote: '' })
        // Cancel the default drag so the browser does not select text
        // underneath a region frame.
        event.preventDefault()
        // Capture only here: it suppresses the native text selection.
        host.setPointerCapture?.(event.pointerId)
      }

      const onPointerMove = (event) => {
        // Geometry is measured on pointerup; moves only keep the live preview
        // roughly in sync and are allowed to be missed.
        const host = event.currentTarget
        const origin = dragRef.current
        if (!host || origin === null || typeof origin.ox !== 'number') return
        const bounds = host.getBoundingClientRect()
        if (bounds.width <= 0 || bounds.height <= 0) return
        const x = (event.clientX - bounds.left) / bounds.width
        const y = (event.clientY - bounds.top) / bounds.height
        setDraft((current) => {
          if (!current || !current.dragging) return current
          return {
            ...current,
            x: Math.min(origin.ox, x),
            y: Math.min(origin.oy, y),
            w: Math.abs(x - origin.ox),
            h: Math.abs(y - origin.oy),
          }
        })
      }
      const handlePointerUp = (page) => (event) => {
        const selection = window.getSelection()
        const quote = selection && !selection.isCollapsed ? String(selection).trim() : ''
        // Measure the drag from the stored origin to this event: pointermove
        // delivery is unreliable under pointer capture, the coordinates are not.
        const host = event.currentTarget
        const origin = dragRef.current
        let geometry = null
        if (host && origin !== null && typeof origin.ox === 'number') {
          const bounds = host.getBoundingClientRect()
          if (bounds.width > 0 && bounds.height > 0) {
            const x = (event.clientX - bounds.left) / bounds.width
            const y = (event.clientY - bounds.top) / bounds.height
            geometry = {
              x: Math.min(origin.ox, x),
              y: Math.min(origin.oy, y),
              w: Math.abs(x - origin.ox),
              h: Math.abs(y - origin.oy),
            }
          }
        }
        // A press that started on text but produced no selection is a frame,
        // not a dead gesture: fall through to the region path.
        // A press that started on text but produced no selection is a frame,
        // not a dead gesture: fall through to the region path.
        if (dragOnText.current && quote !== '') {
        swallowClick.current = true
          onTextSelect(page)(event)
          return
        }
        if (geometry === null || geometry.w < 0.008 || geometry.h < 0.008) {
          setDraft(null)
          return
        }
        // The click that follows this pointerup must not wipe the new draft.
        // A framed region gets the same 引用/批注 strip as a text pick:
        // quoting an area without commenting is a valid use.
        pageSelection.current = { page, ...geometry, quote: '' }
        // Swallow the click that ends this drag, otherwise the page handler
        // treats it as a blank click and closes the strip we just opened.
        swallowClick.current = true
        if (props.onSelectRegion) {
          const bounds = host.getBoundingClientRect()
          props.onSelectRegion({
            x: Math.min(window.innerWidth - 220, Math.max(12, bounds.left + geometry.x * bounds.width)),
            y: Math.min(window.innerHeight - 80, bounds.top + (geometry.y + geometry.h) * bounds.height + 8),
            page,
            rect: geometry,
          })
          // Keep the frame visible while the strip is open: the user must see
          // which area they are about to quote or comment on.
          setDraft({ page, ...geometry, dragging: false, note: '', quote: '' })
          setComposing(false)
          return
        }
        swallowClick.current = true
        setDraft({ page, ...geometry, dragging: false, note: '', quote: '' })
      }

      // Text selection in the rendered page: read it on pointer-up so the
      // bubble carries the exact words instead of a rectangle only.
      // Native selection inside the invisible text layer needs a visible
      // colour; the spans are transparent so only this rule shows the pick.
      useEffect(() => {
        const id = 'doc-annotation-selection-style'
        if (document.getElementById(id)) return undefined
        const style = document.createElement('style')
        style.id = id
        style.textContent = '[data-pdf-text] ::selection{background:rgba(64,120,255,0.38);color:transparent;}'
        document.head.appendChild(style)
        return () => { try { style.remove() } catch { /* already gone */ } }
      }, [])

      const onTextSelect = (page) => (event) => {
        const selection = window.getSelection()
        const host = event.currentTarget
        // The selection only has to start inside the page: a drag that ends a
        // few pixels outside still describes words on this page.
        if (!host || !host.contains(selection.anchorNode)) return
        const quote = String(selection).trim()
        if (quote === '') return
        // Do not touch the parent panel here: a parent setState remounts this
        // component and the draft we are about to create would be lost.
        const range = selection.getRangeAt(0)
        // Prefer the per-span boxes recorded when the layer was built: range
        // rectangles measured later can be stale, which put boxes far below
        // the words the user picked.
        const spanOf = (node) => {
          const element = node && node.nodeType === 3 ? node.parentElement : node
          return element && typeof element.closest === 'function' ? element.closest('[data-pdf-text] span') : null
        }
        const boxOf = (span) => ({
          x: Number(span.dataset.nx), y: Number(span.dataset.ny),
          w: Number(span.dataset.nw), h: Number(span.dataset.nh),
        })
        const layer = host.querySelector('[data-pdf-text]')
        const bounds = layer !== null ? layer.getBoundingClientRect() : host.getBoundingClientRect()
        const rects = Array.from(range.getClientRects()).filter(rect => rect.width >= 1 && rect.height >= 1)
        let box = null
        if (rects.length > 0 && bounds.width > 0 && bounds.height > 0) {
          // Mark the line the annotation starts on: a union of every rect grows
          // to several lines as soon as the drag grazes the next one.
          const first = rects.reduce((best, rect) => (rect.top < best.top || (rect.top === best.top && rect.left < best.left) ? rect : best), rects[0])
          const height = Math.max(first.height, rects[0].height)
          box = {
            x: (first.left - bounds.left) / bounds.width,
            y: (first.top - bounds.top) / bounds.height,
            w: (first.right - first.left) / bounds.width,
            h: height / bounds.height,
          }
        }
        const geometry = {
          page,
          x: Math.max(0, Math.min(1, box.x)),
          y: Math.max(0, Math.min(1, box.y)),
          w: Math.max(0.01, Math.min(1, box.w)),
          h: Math.max(0.005, Math.min(1, box.h)),
        }
        // Same flow as the Markdown view: show the 引用/批注 strip first and
        // only create the draft when the user asks to comment.
        const anchor = range.getBoundingClientRect()
        pageSelection.current = { ...geometry, quote }
        if (props.onSelectQuote) {
          props.onSelectQuote({ quote, x: Math.min(window.innerWidth - 220, Math.max(12, anchor.left + anchor.width / 2 - 90)), y: anchor.bottom + 8 })
          return
        }
        setDraft({ ...geometry, dragging: false, note: '', quote })
      }
      const save = async () => {
        if (!draft || draft.dragging) return
        const note = String(draft.note ?? '').trim()
        if (note === '' && String(draft.quote ?? '') === '') {
          setError(L('写一句意见再保存；位置已经记录，agent 会自己看这块区域。', 'Write a comment before saving; the position is recorded and the agent can inspect that region.'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const round4 = (value) => {
            const number = Number(value)
            if (!Number.isFinite(number)) return 0
            return Math.round(Math.min(Math.max(number, 0), 1) * 10000) / 10000
          }
          const width = round4(draft.w)
          const height = round4(draft.h)
          // A text selection can collapse, and a box at the page edge can
          // overflow it: fall back to the page, or fit the box inside.
          const rect = width <= 0 || height <= 0
            ? { x: 0, y: 0, w: 1, h: 1 }
            : {
              x: Math.min(round4(draft.x), 1 - width),
              y: Math.min(round4(draft.y), 1 - height),
              w: width,
              h: height,
            }
          const annotation = {
            kind: 'region',
            page: draft.page,
            rect,
            note,
            quote: String(draft.quote ?? ''),
            status: 'draft',
          }
          const result = await post('/doc-annotation/save', { path, annotation })
          if (result?.error) {
            void fetch(`${apiBase()}/doc-annotation/log`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: `pdf save rejected: ${String(result.error)} payload=${JSON.stringify(annotation)}` }) }).catch(() => {})
          }
          if (result?.error) { setError(String(result.error)) } else {
            // Same delivery as the Markdown view: put the block in the
            props.onComment?.(commentBlock(result.annotation))
            setDraft(null)
            await refresh()
          }
        } catch (problem) {
          setError(String(problem?.message ?? problem))
        } finally {
          setBusy(false)
        }
      }

      if (status.state === 'failed') {
        return h('div', { style: { padding: 12, fontSize: 12, color: '#c0392b', wordBreak: 'break-all' } },
          L(`PDF 渲染失败：${status.error}`, `PDF render failed: ${status.error}`))
      }

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12, height: '100%', minHeight: 0 } },
        h('div', { style: { flex: '1 1 auto', minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 12 } },
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, opacity: 0.7 } },
          L('选中文字即可批注；在空白处拖动可直接框选', 'Select text to comment, or drag on empty space to frame a region')),
        error === '' ? null : h('div', { style: { color: '#c0392b', fontSize: 12 } }, error),
        pages.map((page) => h('div', {
          key: page,
          style: { position: 'relative', margin: '0 auto', maxWidth: 820, background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.18)' },
          onPointerDown: onPointerDown(page),
          onPointerMove,
          onPointerUp: handlePointerUp(page),
          onClick: (event) => {
            // A click follows pointerup; with a live selection it must not
            // wipe the draft the selection just created.
              if (swallowClick.current) { swallowClick.current = false; return }
            // Clicks inside the composer bubble belong to the form, not the page.
            if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-annotation-bubble]') !== null) return
            const live = window.getSelection()
            if (live && !live.isCollapsed && String(live).trim() !== '') return
            const host = event.currentTarget
            if (!host) return
            const bounds = host.getBoundingClientRect()
            const x = (event.clientX - bounds.left) / bounds.width
            const y = (event.clientY - bounds.top) / bounds.height
            const hit = props.annotations.find(annotation => annotation.kind === 'region'
              && annotation.status !== 'archived'
              && Number(annotation.page) === page
              && x >= annotation.rect.x && x <= annotation.rect.x + annotation.rect.w
              && y >= annotation.rect.y && y <= annotation.rect.y + annotation.rect.h)
            if (hit !== undefined) { props.onOpen?.(hit); return }
            // A blank click also dismisses the 引用/批注 strip.
            props.onDismissStrip?.()
            // Nothing hit: drop the draft and the open panel so the
            // next annotation starts from a clean slate.
            setDraft(null)
            props.onClose?.()
          },
        },
        h('canvas', { 'data-pdf-canvas': String(page), style: { display: 'block', width: '100%' } }),
        h('div', {
          'data-pdf-text': String(page),
          style: { position: 'absolute', inset: 0, overflow: 'hidden', lineHeight: 1, opacity: 0.9 },
        }),

        boxes.filter(annotation => Number(annotation.page) === page).map(annotation => h('div', {
          key: annotation.id,
          title: annotation.note || annotation.quote || L('(无备注)', '(no note)'),
          style: {
            position: 'absolute',
            left: `${annotation.rect.x * 100}%`,
            top: `${annotation.rect.y * 100}%`,
            width: `${annotation.rect.w * 100}%`,
            height: `${annotation.rect.h * 100}%`,
            // Word/PDF text annotations read as a highlight; a framed region
            // keeps the red box so the two are told apart at a glance.
            pointerEvents: 'none',
            ...(String(annotation.quote ?? '') !== ''
              ? { border: 'none', background: 'rgba(255,214,0,0.42)', borderRadius: 2 }
              : { border: '2px solid rgba(214,48,86,0.85)', background: 'rgba(214,48,86,0.12)' }),
          },
        })),
        draft && draft.page === page && draft.w > 0
          ? h('div', {
            style: {
              position: 'absolute',
              left: `${draft.x * 100}%`, top: `${draft.y * 100}%`,
              width: `${draft.w * 100}%`, height: `${draft.h * 100}%`,
              // A text draft reads as a highlight, a region draft as a frame.
              ...(String(draft.quote ?? '') !== ''
                ? { background: 'rgba(255,214,0,0.45)', borderRadius: 2 }
                : { border: '2px dashed rgba(64,120,255,0.9)' }),
              pointerEvents: 'none',
            },
          })
          : null)),
        status.count > pages[pages.length - 1]
          ? h('div', { style: { textAlign: 'center', padding: '4px 0 10px' } },
            h('button', {
              type: 'button', style: buttonStyle,
              onClick: () => setPages((current) => [...current, current[current.length - 1] + 1]),
            }, L('加载下一页', 'Load more')))
          : null,
        status.count > 0
          ? h('div', { style: { textAlign: 'center', fontSize: 11, opacity: 0.6 } }, L(`共 ${status.count} 页`, `${status.count} pages in total`))
          : null,
        ),
        composing && draft && !draft.dragging
          ? h('div', {
            'data-annotation-bubble': '1',
            style: {
              position: 'relative', display: 'flex', flexDirection: 'column', gap: 6,
              padding: 8, borderRadius: 8, background: C.panel, color: C.text,
              border: '1px solid ' + C.border, boxShadow: '0 4px 16px rgba(0,0,0,0.28)',
            },
          },
          String(draft.quote ?? '') === ''
            ? null
            : h('div', { style: { fontSize: 12, opacity: 0.85 } }, L(`引用：${String(draft.quote).slice(0, 160)}`, `Quote: ${String(draft.quote).slice(0, 160)}`)),
          h('textarea', {
            value: draft.note ?? '',
            autoFocus: true,
            rows: 2,
            placeholder: L('写一句意见；这块区域会连图一起交给 agent', 'Write a comment; this region goes to the agent together with the image'),
            style: { width: '100%', resize: 'vertical', borderRadius: 6, border: '1px solid ' + C.border, background: 'transparent', color: C.text, padding: 6, fontSize: 13 },
            onChange: (event) => setDraft((current) => (current ? { ...current, note: event.target.value } : current)),
            onKeyDown: (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void save() } },
          }),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
            h('button', { type: 'button', style: buttonStyle, onClick: () => setDraft(null) }, L('取消', 'Cancel')),
            h('button', { type: 'button', style: buttonStyle, disabled: busy, onClick: save }, busy ? L('保存中…', 'Saving…') : L('添加批注', 'Add annotation'))))
          : null)
    }

    /**
     * Map one pdf.js text item into page-pixel coordinates.
     * @param viewport - the page viewport used for the canvas.
     * @param transform - the item transform matrix.
     * @returns absolute position and font size, or null when unusable.
     */
    function pdfjsTransform(viewport, transform) {
      if (!Array.isArray(transform) || transform.length < 6) return null
      const [a, b, c, d, e, f] = transform
      const tx = viewport.transform
      const x = tx[0] * e + tx[2] * f + tx[4]
      const y = tx[1] * e + tx[3] * f + tx[5]
      const scale = Math.hypot(tx[0] * a + tx[2] * b, tx[1] * a + tx[3] * b)
      const angle = Math.atan2(tx[1] * a + tx[3] * b, tx[0] * a + tx[2] * b)
      // PDF.js maps to a top-down coordinate system through viewport.transform,
      // so tx[5] already counts from the top: flipping it again put every
      // span near the bottom of the page.
      return { left: x, top: y - Math.abs(scale), fontSize: Math.abs(scale) || 12, scale: Math.abs(scale) || 12, unit: viewport.scale, rotate: angle }
    }
    function PageView(props) {
      try {
        return PageViewInner(props)
      } catch (error) {
        const text = `${String(error?.name ?? 'Error')}: ${String(error?.message ?? error)}`
        try {
          void fetch(`${apiBase()}/doc-annotation/log`, {
            method: 'POST',
            credentials: 'omit',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: `page-view render ${text}\n${String(error?.stack ?? '').slice(0, 1500)}` }),
          })
        } catch { /* logging is best effort */ }
        return h('div', { style: { padding: 12, fontSize: 12, lineHeight: 1.7, color: '#c0392b', wordBreak: 'break-all' } },
          L(`页视图出错：${text}`, `Page view failed: ${text}`))
      }
    }

    function PageViewInner(props) {
      const path = props.path
      const renderer = props.renderer
      const [pageList, setPageList] = useState([1])
      const [pageCount, setPageCount] = useState(null)
      const [draft, setDraft] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const boxes = props.annotations.filter(annotation => annotation.kind === 'region' && annotation.status !== 'archived')

      const imageUrl = (page) => `${apiBase()}/doc-annotation/page?path=${encodeURIComponent(path)}&n=${page}&dpi=110`

      // The page count rides on the first page response header, so probe once.
      useEffect(() => {
        let cancelled = false
        void (async () => {
          try {
            const response = await fetch(imageUrl(1))
            const total = Number(response.headers.get('x-page-count') ?? '')
            if (!cancelled && Number.isInteger(total) && total > 0) setPageCount(total)
          } catch { /* unknown page count: keep the load-more path */ }
        })()
        return () => { cancelled = true }
      }, [path])

      const loadMore = useCallback(() => {
        setPageList((current) => {
          const next = current[current.length - 1] + 1
          if (pageCount !== null && next > pageCount) return current
          return [...current, next]
        })
      }, [pageCount])

      const onPointerDown = (page) => (event) => {
        const host = event.currentTarget
        const bounds = host.getBoundingClientRect()
        const originX = (event.clientX - bounds.left) / bounds.width
        const originY = (event.clientY - bounds.top) / bounds.height
        setDraft({ page, x: originX, y: originY, w: 0, h: 0, originX, originY, dragging: true })
        host.setPointerCapture?.(event.pointerId)
      }

      const onPointerMove = (event) => {
        // Read the box now: React nulls `currentTarget` once the handler
        // returns, and the state updater below can run later.
        const host = event.currentTarget
        if (!host) return
        const bounds = host.getBoundingClientRect()
        const x = (event.clientX - bounds.left) / bounds.width
        const y = (event.clientY - bounds.top) / bounds.height
        setDraft((current) => {
          if (!current || !current.dragging) return current
          return {
            ...current,
            x: Math.min(current.originX, x),
            y: Math.min(current.originY, y),
            w: Math.abs(x - current.originX),
            h: Math.abs(y - current.originY),
          }
        })
      }

      const onPointerUp = () => {
        setDraft((current) => {
          if (!current || !current.dragging) return current
          if (current.w < 0.01 || current.h < 0.01) return null
          return { ...current, dragging: false, note: '' }
        })
      }

      const save = async () => {
        if (!draft || draft.dragging) return
        if (String(draft.note ?? '').trim() === '') {
          setError(L('写一句意见再保存；位置已经记录，agent 会自己看这块区域。', 'Write a comment before saving; the position is recorded and the agent can inspect that region.'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const crop = await cropRegion(path, draft.page, draft, 900)
          const annotation = {
            kind: 'region',
            page: draft.page,
            rect: { x: draft.x, y: draft.y, w: draft.w, h: draft.h },
            note: String(draft.note ?? '').trim(),
            quote: '',
            status: 'draft',
          }
          if (crop !== '') annotation.crop = crop
          const result = await post('/doc-annotation/save', { path, annotation })
          if (result?.error) {
            setError(String(result.error))
          } else {
            setDraft(null)
            await refresh()
          }
        } catch (problem) {
          setError(String(problem?.message ?? problem))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
        error === '' ? null : h('div', { style: { color: '#c0392b', fontSize: 12 } }, error),
        pageList.map((page) => h('div', {
          key: page,
          style: { position: 'relative', margin: '0 auto', maxWidth: 820, boxShadow: '0 1px 4px rgba(0,0,0,0.18)', background: '#fff' },
        },
        h('img', {
          src: imageUrl(page),
          alt: L(`第 ${page} 页`, `page ${page}`),
          style: { display: 'block', width: '100%', height: 'auto', userSelect: 'none' },
        }),
        h('div', {
          style: { position: 'absolute', inset: 0, cursor: 'crosshair', touchAction: 'none' },
          onPointerDown: onPointerDown(page),
          onPointerMove,
          onPointerUp,
          onPointerCancel: onPointerUp,
        },
        boxes.filter(annotation => Number(annotation.page) === page).map(annotation => h('button', {
          key: annotation.id,
          type: 'button',
          title: annotation.note || L('(无备注)', '(no note)'),
          style: {
            position: 'absolute',
            left: `${annotation.rect.x * 100}%`,
            top: `${annotation.rect.y * 100}%`,
            width: `${annotation.rect.w * 100}%`,
            height: `${annotation.rect.h * 100}%`,
            border: '2px solid rgba(214,48,86,0.85)',
            background: 'rgba(214,48,86,0.14)',
            borderRadius: 3,
            padding: 0,
            cursor: 'pointer',
          },
          onClick: (event) => { event.stopPropagation(); props.onOpen?.(annotation) },
        })),
        draft && draft.page === page
          ? h('div', {
            style: {
              position: 'absolute',
              left: `${draft.x * 100}%`,
              top: `${draft.y * 100}%`,
              width: `${draft.w * 100}%`,
              height: `${draft.h * 100}%`,
              border: '2px dashed rgba(64,120,255,0.9)',
              background: 'rgba(64,120,255,0.10)',
              pointerEvents: 'none',
            },
          })
          : null),
        composing && draft && draft.page === page && !draft.dragging
          ? h('div', {
            'data-annotation-bubble': '1',
          },
          h('textarea', {
            value: draft.note ?? '',
            autoFocus: true,
            placeholder: L('写一句意见；这块区域的图会一并交给 agent，它自己看', 'Write a comment; the image of this region goes to the agent, which inspects it'),
            rows: 2,
            style: { width: '100%', resize: 'vertical', borderRadius: 6, border: '1px solid ' + C.border, background: 'transparent', color: C.text, padding: 6, fontSize: 13 },
            onKeyDown: (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void save() } },
          }),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
            h('button', { type: 'button', style: buttonStyle, onClick: () => setDraft(null) }, L('取消', 'Cancel')),
            h('button', { type: 'button', style: buttonStyle, disabled: busy, onClick: save }, busy ? L('保存中…', 'Saving…') : L('添加批注', 'Add annotation'))))
          : null)),
        pageCount !== null && pageList[pageList.length - 1] >= pageCount
          ? null
          : h('div', { style: { textAlign: 'center', padding: '4px 0 10px' } },
            h('button', { type: 'button', style: buttonStyle, onClick: loadMore }, L('加载下一页', 'Load more'))),
        pageCount !== null ? h('div', { style: { textAlign: 'center', fontSize: 11, opacity: 0.6 } }, L(`共 ${pageCount} 页`, `${pageCount} pages in total`)) : null)
    }

    /**
     * Crop one page region into a small PNG data URL, so the agent can look at
     * the exact area without the user describing it.
     */
    async function cropRegion(path, page, rect, maxWidth) {
      try {
        const response = await fetch(`${apiBase()}/doc-annotation/page?path=${encodeURIComponent(path)}&n=${page}&dpi=110`)
        if (!response.ok) return ''
        const bitmap = await createImageBitmap(await response.blob())
        const sx = Math.max(0, Math.round(rect.x * bitmap.width))
        const sy = Math.max(0, Math.round(rect.y * bitmap.height))
        const sw = Math.max(1, Math.round(rect.w * bitmap.width))
        const sh = Math.max(1, Math.round(rect.h * bitmap.height))
        const scale = Math.min(1, maxWidth / sw)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(sw * scale))
        canvas.height = Math.max(1, Math.round(sh * scale))
        const context = canvas.getContext('2d')
        if (!context) return ''
        context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/png')
      } catch {
        return ''
      }
    }

    /**
     * Raster images can only be framed, never text-selected: the picture has no
     * selectable glyphs. The pane keeps the same contract as the page view
     * (drag a box, comment, then the block lands in the composer).
     * @param props - path, annotations, onOpen, onClose, onComment.
     */
    function ImagePane(props) {
      const path = props.pathOverride || pathOf(props.resourceAddress)
      const [draft, setDraft] = useState(null)
      const [composing, setComposing] = useState(false)
      const [note, setNote] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const origin = useRef(null)
      const boxRef = useRef(null)
      const swallowClick = useRef(false)

      // The parent strip asks for the composer through this.
      useEffect(() => {
        props.registerCompose?.((selection) => {
          if (selection) setDraft({ ...selection, dragging: false })
          setComposing(true)
        })
      }, [])

      const boxes = props.annotations.filter(annotation => annotation.kind === 'region' && annotation.status !== 'archived')

      const point = (event) => {
        const host = event.currentTarget
        const bounds = host.getBoundingClientRect()
        if (bounds.width <= 0 || bounds.height <= 0) return null
        return {
          x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
          y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
        }
      }

      const onPointerDown = (event) => {
        // A new gesture starts clean: the trailing click of the previous one
        // has already been swallowed by its own handler.
        swallowClick.current = false
        if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-annotation-bubble]') !== null) return
        const start = point(event)
        if (start === null) return
        origin.current = start
        setDraft({ x: start.x, y: start.y, w: 0, h: 0, dragging: true })
        setError('')
      }

      const onPointerMove = (event) => {
        if (origin.current === null) return
        const now = point(event)
        if (now === null) return
          const start = origin.current
          const box = {
            x: Math.min(start.x, now.x),
            y: Math.min(start.y, now.y),
            w: Math.abs(now.x - start.x),
            h: Math.abs(now.y - start.y),
          }
          boxRef.current = box
          setDraft({ ...box, dragging: true })

      }
      const onPointerUp = (event) => {
        if (origin.current === null) return
        origin.current = null
        const box = boxRef.current
        if (box === null || box.w < 0.01 || box.h < 0.01) {
          setDraft(null)
          return
        }
        // Only a real frame swallows the trailing click: a plain click must
        // reach the page handler so it can dismiss the strip.
        swallowClick.current = true
        // Keep the frame, then let the parent show the 引用/批注 strip next to
        // the framed area (not in the middle of the window).
        setDraft({ ...box, dragging: false })
        setComposing(false)
        const host = event.currentTarget
        const bounds = host ? host.getBoundingClientRect() : null
        const anchorX = bounds ? bounds.left + box.x * bounds.width : window.innerWidth / 2 - 110
        const anchorY = bounds ? bounds.top + (box.y + box.h) * bounds.height + 8 : 140
        props.onSelectRegion?.({
          x: Math.min(window.innerWidth - 220, Math.max(12, anchorX)),
          y: Math.min(window.innerHeight - 80, Math.max(12, anchorY)),
          page: 1,
          rect: { x: box.x, y: box.y, w: box.w, h: box.h },
        })
      }
      const save = async () => {
        if (draft === null || draft.dragging) return
        if (note.trim() === '') {
          setError(L('写一句意见再保存；位置已经记录，agent 会自己看这块区域。', 'Write a comment before saving; the position is recorded and the agent can inspect that region.'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const annotation = {
            kind: 'region',
            page: 1,
            rect: { x: draft.x, y: draft.y, w: draft.w, h: draft.h },
            note: note.trim(),
            quote: '',
            status: 'draft',
            address: props.resourceAddress,
          }
          const result = await post('/doc-annotation/save', { path, annotation })
          if (result?.error) {
            setError(String(result.error))
            return
          }
          props.onComment?.(commentBlock(result.annotation))
          setDraft(null)
          setNote('')
          await refresh()
        } catch (problem) {
          setError(String(problem?.message ?? problem))
        } finally {
          setBusy(false)
        }
      }

      const dirty = composing && draft !== null && !draft.dragging

      // Clicking the pane background around the image must also close the strip:
      // the image element itself only covers its own pixels.
      return h('div', {
        style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, gap: 10 },
        onClick: (event) => {
              if (swallowClick.current) { swallowClick.current = false; return }
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('[data-annotation-page]') !== null) return
          if (target && typeof target.closest === 'function' && target.closest('[data-annotation-bubble]') !== null) return
          props.onDismissStrip?.()
          setDraft(null)
        },
      },
        h('div', { style: { fontSize: 12, opacity: 0.7 } }, L('图片没有可选文字：直接拖框标注区域', 'Images have no selectable text; drag a frame to annotate a region')),
        error === '' ? null : h('div', { style: { color: '#c0392b', fontSize: 12 } }, error),
        h('div', { style: { flex: '1 1 auto', minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' } },
          h('div', {
            style: { position: 'relative', margin: '0 auto', maxWidth: 900, lineHeight: 0, boxShadow: '0 1px 4px rgba(0,0,0,0.18)' },
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onClick: (event) => {
              if (swallowClick.current) { swallowClick.current = false; return }
              if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-annotation-bubble]') !== null) return
              const bounds = event.currentTarget.getBoundingClientRect()
              const x = (event.clientX - bounds.left) / bounds.width
              const y = (event.clientY - bounds.top) / bounds.height
              const hit = boxes.find(annotation => x >= annotation.rect.x && x <= annotation.rect.x + annotation.rect.w
                && y >= annotation.rect.y && y <= annotation.rect.y + annotation.rect.h)
              if (hit !== undefined) { props.onOpen?.(hit); return }
            // A blank click also dismisses the 引用/批注 strip.
            props.onDismissStrip?.()
              setDraft(null)
              props.onClose?.()
            },
          },
          h('img', {
            src: `${apiBase()}/doc-annotation/file?path=${encodeURIComponent(path)}`,
            style: { display: 'block', width: '100%', height: 'auto', userSelect: 'none' },
            draggable: false,
          }),
          boxes.map(annotation => h('div', {
            key: annotation.id,
            title: annotation.note || L('(无备注)', '(no note)'),
            style: {
              position: 'absolute',
              left: `${annotation.rect.x * 100}%`,
              top: `${annotation.rect.y * 100}%`,
              width: `${annotation.rect.w * 100}%`,
              height: `${annotation.rect.h * 100}%`,
              border: '2px solid rgba(214,48,86,0.85)',
              background: 'rgba(214,48,86,0.12)',
              pointerEvents: 'none',
            },
          })),
          draft !== null
            ? h('div', {
              style: {
                position: 'absolute',
                left: `${draft.x * 100}%`, top: `${draft.y * 100}%`,
                width: `${draft.w * 100}%`, height: `${draft.h * 100}%`,
                border: '2px dashed rgba(64,120,255,0.9)',
                pointerEvents: 'none',
              },
            })
            : null)),
        dirty
          ? h('div', {
            'data-annotation-bubble': '1',
            style: { flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 8, background: C.panel, color: C.text, border: '1px solid ' + C.border },
          },
          h('textarea', {
            value: note,
            autoFocus: true,
            rows: 2,
            placeholder: L('写一句意见；这块区域会连图一起交给 agent', 'Write a comment; this region goes to the agent together with the image'),
            style: { width: '100%', resize: 'vertical', borderRadius: 6, border: '1px solid ' + C.border, background: 'transparent', color: C.text, padding: 6, fontSize: 13 },
            onChange: (event) => setNote(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void save() } },
          }),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
            h('button', { type: 'button', style: buttonStyle, onClick: () => { setDraft(null); setNote('') } }, L('取消', 'Cancel')),
            h('button', { type: 'button', style: buttonStyle, disabled: busy, onClick: save }, busy ? L('保存中…', 'Saving…') : L('添加批注', 'Add annotation'))))
          : null)
    }

    /**
     * Render the annotated body, but never let a throw blank the whole pane:
     * report it and show the message in place.
     * @param props - the view props.
     */
    function AnnotatedView(props) {
      try {
        return AnnotatedViewInner(props)
      } catch (error) {
        const text = `${String(error?.name ?? 'Error')}: ${String(error?.message ?? error)}`
        try {
          void fetch(`${apiBase()}/doc-annotation/log`, {
            method: 'POST',
            credentials: 'omit',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: `annotated-view render ${text}\n${String(error?.stack ?? '').slice(0, 1500)}` }),
          })
        } catch { /* logging is best effort */ }
        return h('div', { style: { padding: 16, fontSize: 12, color: '#c0392b', wordBreak: 'break-all' } },
          L(`批注视图渲染失败：${text}`, `Annotated view failed to render: ${text}`))
      }
    }

    function AnnotatedViewInner(props) {
      // A save must insert its block exactly once: the panel can dispatch the
      // same save twice (button plus keyboard), and two identical quotes are
      // impossible to tell apart afterwards.
      const lastSaved = useRef('')
      const [loaded, setLoaded] = useState({ status: 'idle', text: '', error: '' })
      const content = props.content
      const address = props.resourceAddress

      // `loading: 'renderer'` mounts this body before any content exists, so the
      // body owns the read and can surface a real failure instead of an endless
      // loading line.
      useEffect(() => {
        if (!content || content.kind !== 'renderer') return undefined
        let cancelled = false
        const revision = content.revision
        setLoaded({ status: 'loading', text: '', error: '' })
        void (async () => {
          try {
            const bytes = await props.readBytes(sessionOf(address), pathOf(address))
            if (cancelled) return
            const text = decodeText(bytes)
            content.loaded(String(text.length))
            setLoaded({ status: 'ready', text, error: '' })
          } catch (error) {
            if (cancelled) return
            content.failed()
            setLoaded({ status: 'failed', text: '', error: String(error?.message ?? error) })
          }
        })()
        return () => { cancelled = true }
      }, [content?.kind, content?.revision, address])

      const [officeMode, setOfficeMode] = useState('page')
      const [extracted, setExtracted] = useState({ status: 'idle', text: '', error: '' })
      const path = props.pathOverride || pathOf(props.resourceAddress)

      // Decide the body by extension, not by a network probe: the probe can
      // fail silently (relative path form, transport prefix) and would then
      // decode a binary document as text, which is the worst outcome here.
      const extension = (() => {
        const name = String(path ?? '')
        const dot = name.lastIndexOf('.')
        return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
      })()
      const OFFICE_EXTENSIONS = ['doc', 'docx', 'odt', 'rtf', 'ppt', 'pptx', 'xls', 'xlsx']
      const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']
      const isImage = IMAGE_EXTENSIONS.includes(extension)
      const isTable = extension === 'csv' || extension === 'tsv'
      const isOffice = OFFICE_EXTENSIONS.includes(extension)
      const isPdf = extension === 'pdf'
      const isMarkdown = extension === 'md' || extension === 'markdown'

      // In office text mode the visible text is the extracted one, so the
      // selection offsets must come from it rather than the raw bytes.
      const officeText = isOffice && officeMode === 'text' && extracted.status === 'ready' ? extracted.text : null
      const source = officeText ?? (content?.kind === 'text'
        ? content.text
        : content?.kind === 'bytes'
          ? decodeText(content.data)
          : loaded.text)
      useEffect(() => {
        if (!isOffice || officeMode !== 'text') return
        let cancelled = false
        setExtracted({ status: 'loading', text: '', error: '' })
        void (async () => {
          try {
            const response = await fetch(`${apiBase()}/doc-annotation/text?path=${encodeURIComponent(path)}`)
            const body = await response.json()
            if (cancelled) return
            if (!response.ok || typeof body.text !== 'string') {
              setExtracted({ status: 'failed', text: '', error: String(body.error ?? `HTTP ${response.status}`) })
              return
            }
            setExtracted({ status: 'ready', text: body.text, error: '' })
          } catch (error) {
            if (!cancelled) setExtracted({ status: 'failed', text: '', error: String(error?.message ?? error) })
          }
        })()
        return () => { cancelled = true }
      }, [isOffice, officeMode, path])
      // Office documents can be read as page images (layout) or as extracted
      // text (real word selection); the switch lives in the view header.
      const sessionId = sessionOf(props.resourceAddress)
      const [, force] = useState(0)
      useEffect(() => subscribe(path, () => force(n => n + 1)), [path])
      useEffect(() => { if (store.status === 'idle') refresh() }, [])

      const annotations = annotationsFor(path)
      const [popover, setPopover] = useState(null)
      const pageCompose = useRef(null)
      const [panel, setPanel] = useState(null)
      const rootRef = useRef(null)
      const mdRoot = useRef(null)
      const [mdHtml, setMdHtml] = useState('')
      const [mdFailed, setMdFailed] = useState('')

      const annotationsSignature = annotations
        .map((annotation) => annotation.id + ':' + annotation.start + ':' + annotation.end + ':' + annotation.status)
        .join('|')

      useEffect(() => {
        if (!isMarkdown || source === '') return undefined
        let cancelled = false
        setMdFailed('')
        void (async () => {
          try {
            const html = await renderMarkdown(source, path)
            if (!cancelled) setMdHtml(html)
          } catch (error) {
            if (!cancelled) setMdFailed(String(error?.message ?? error))
          }
        })()
        return () => { cancelled = true }
      }, [isMarkdown, source, path])

      // Highlight annotations on the rendered Markdown once it is in the DOM.
      useEffect(() => {
        if (!isMarkdown) return undefined
        const root = mdRoot.current
        if (!root || mdHtml === '') return undefined
        root.innerHTML = mdHtml
        const visible = annotations.filter((annotation) => annotation.status !== 'archived' || annotation.id === props.focusId)
        const composing = panel && panel.mode === 'compose'
          && Number.isInteger(panel.start) && Number.isInteger(panel.end)
          && panel.end > panel.start
          ? [{ id: '__draft__', start: panel.start, end: panel.end, status: 'draft', line: 0, note: '', quote: '', prefix: panel.glyph ?? '', suffix: String(panel.ordinal ?? 0) }]
          : []
        decorateMarkdown(root, source, visible.concat(composing), (annotation, event) => {
          if (annotation && annotation.id === '__draft__') return
          openPanel(annotation, event)
        }, () => {
          setPopover(null)
          setPanel((current) => (current !== null && current.mode === 'compose' ? null : current))
        })
        return undefined
      }, [isMarkdown, mdHtml, source, annotationsSignature, panel, props.focusId])

      // Jumping from the list scrolls the annotation into view once, then
      // clears the target so ordinary scrolling stays free.
      useEffect(() => {
        const focusId = props.focusId
        if (typeof focusId !== 'string' || focusId === '') return
        const host = rootRef.current
        if (!host) return
        const element = host.querySelector(`[data-ann="${focusId}"]`)
        if (!element) return
        element.scrollIntoView({ block: 'center', behavior: 'smooth' })
        try {
          const base = (MARK_COLORS[annotations.find(entry => entry.id === focusId)?.status ?? 'sent'] ?? {}).background
          element.animate?.(
            [{ background: base ?? 'transparent' }, { background: 'rgba(255,214,0,0.7)' }, { background: base ?? 'transparent' }],
            { duration: 1500, easing: 'ease-out' },
          )
        } catch { /* no WAAPI: the scroll alone is enough */ }
        view.focusId = ''
      }, [props.focusId, source])

      const onSelect = useCallback(() => {
        const selection = window.getSelection()
        // A page/image region has no DOM selection, so its strip must survive
        // the selectionchange that follows the drag.
        const keepStrip = (current) => (current && (current.kind === 'page' || current.kind === 'region') ? current : null)
        if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
          setPopover(keepStrip)
          return
        }
        const range = selection.getRangeAt(0)
        if (!rootRef.current?.contains(range.commonAncestorContainer)) {
          setPopover(keepStrip)
          return
        }
        const start = offsetAt(range.startContainer, range.startOffset)
        const end = offsetAt(range.endContainer, range.endOffset)
        // Selecting inside a formula (KaTeX) has no text offsets: snap the
        // boundary to the formula's own source range so it can be annotated.
        const mathAncestor = (node) => {
          let element = node && node.nodeType === 3 ? node.parentElement : node
          while (element && element !== rootRef.current) {
            if (element.hasAttribute?.('data-ms') && element.hasAttribute?.('data-me')) return element
            element = element.parentElement
          }
          return null
        }
        const startMath = mathAncestor(range.startContainer)
        const endMath = mathAncestor(range.endContainer)
        // A selection entirely inside one formula is stored as that formula's
        // range plus the selected glyphs, so the highlight can be exact.
        if (startMath !== null && startMath === endMath) {
          const ms = Number(startMath.getAttribute('data-ms'))
          const me = Number(startMath.getAttribute('data-me'))
          const glyph = String(selection.toString()).trim()
          if (Number.isFinite(ms) && Number.isFinite(me) && me > ms && glyph !== '') {
            let ordinal = 0
            try {
              const matches = collectGlyphMatches(startMath, glyphTokensOf(glyph))
              if (matches.length > 1) {
                const anchor = range.startContainer
                const anchorOffset = range.startOffset
                ordinal = matches.filter((parts) => {
                  const first = parts[0]
                  if (first.node === anchor) return first.index < anchorOffset
                  return (first.node.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
                }).length
                if (ordinal >= matches.length) ordinal = matches.length - 1
              }
            } catch { ordinal = 0 }
            const mathRect = range.getBoundingClientRect()
            const stripHeight = 36
            const below = mathRect.bottom + 8
            const above = mathRect.top - stripHeight - 8
            const y = below + stripHeight < window.innerHeight ? below : Math.max(8, above)
            setPopover({
              start: ms,
              end: me,
              quote: source.slice(ms, me),
              glyph,
              ordinal,
              x: Math.min(window.innerWidth - 220, Math.max(12, mathRect.left + mathRect.width / 2 - 90)),
              y,
            })
            return
          }
        }
        if (startMath === null && endMath === null && (start === null || end === null)) return
        // A boundary inside a formula snaps to that formula's range, so a
        // selection that starts or ends in a formula keeps a real range.
        let from = start
        let to = end
        if (startMath !== null) from = Number(startMath.getAttribute('data-ms'))
        if (endMath !== null) to = Number(endMath.getAttribute('data-me'))
        if (from === null || to === null) return
        // A drifted mapping must never produce a wrong range: when the computed
        // length disagrees with the selected text, locate the quote in the source.
        const quoteText = String(selection.toString())
        if (quoteText !== '' && Math.abs(to - from) !== quoteText.length) {
          let block = range.commonAncestorContainer
          if (block && block.nodeType === 3) block = block.parentElement
          while (block && block !== rootRef.current && !(block.hasAttribute && block.hasAttribute('data-s'))) block = block.parentElement
          const blockStart = block && block.hasAttribute && block.hasAttribute('data-s') ? Number(block.getAttribute('data-s')) : 0
          const blockEnd = block && block.hasAttribute && block.hasAttribute('data-e') ? Number(block.getAttribute('data-e')) : source.length
          const local = source.slice(blockStart, blockEnd).indexOf(quoteText)
          if (local >= 0) {
            from = blockStart + local
            to = from + quoteText.length
          } else {
            const global = source.indexOf(quoteText)
            if (global >= 0) { from = global; to = global + quoteText.length }
          }
        }
        const startInt = Number.isFinite(from) ? Math.round(from) : null
        const endInt = Number.isFinite(to) ? Math.round(to) : null
        if (startInt === null || endInt === null) return
        from = Math.min(startInt, endInt)
        to = Math.max(startInt, endInt)
        if (to - from < 1) return
        // A formula selection can map to a range whose slice is empty; the
        // selection text is still a valid quote in that case.
        let quote = source.slice(from, to)
        if (quote === '') quote = quoteText
        if (quote === '') quote = range.toString()
        if (quote === '') return
        const rect = range.getBoundingClientRect()
        // Keep the strip off the selected line: below it normally, above it when
        // the quote sits near the bottom of the viewport.
        const stripHeight = 36
        const below = rect.bottom + 8
        const above = rect.top - stripHeight - 8
        const y = below + stripHeight < window.innerHeight ? below : Math.max(8, above)
        setPopover({
          start: from,
          end: to,
          quote,
          selected: String(range.toString() || quoteText || quote).trim(),
          x: Math.min(window.innerWidth - 220, Math.max(12, rect.left + rect.width / 2 - 90)),
          y,
        })
      }, [source])

      useEffect(() => {
        const root = rootRef.current
        if (!root) return undefined
        const handler = () => { setTimeout(onSelect, 0) }
        root.addEventListener('mouseup', handler)
        return () => root.removeEventListener('mouseup', handler)
      }, [onSelect])

      useEffect(() => {
        const dismiss = (event) => {
          const target = event.target
          if (!(target instanceof Element)) return
          if (target.closest('[data-annotation-popover]')) return
          if (target.closest('mark[data-ann]')) return
          if (target.closest('textarea')) return
          setPopover((current) => (current === null ? current : null))
          try { window.getSelection()?.removeAllRanges() } catch { /* no selection */ }
        }
        document.addEventListener('mousedown', dismiss, true)
        return () => document.removeEventListener('mousedown', dismiss, true)
      }, [])

      useEffect(() => {
        const handler = () => setTimeout(onSelect, 0)
        document.addEventListener('mouseup', handler)
        document.addEventListener('keyup', handler)
        document.addEventListener('selectionchange', handler)
        return () => {
          document.removeEventListener('mouseup', handler)
          document.removeEventListener('keyup', handler)
          document.removeEventListener('selectionchange', handler)
        }
      }, [onSelect])

      // Read lazily: the dock may mount after this body and register the
      // composer actions later.
      const actions = () => inputActionsFor(sessionId)
      const quoteSelection = useCallback(() => {
        if (!popover) return
        if (popover.kind === 'region') {
          // Quoting an area without commenting: the block carries the page and
          const region = popover.region
          const pageNumber = popover.page ?? 1
          if (region && actions()) {
            const percent = (value) => `${Math.round(value * 100)}%`
            actions().insertQuote(L(`> 区域引用：第 ${pageNumber} 页 x ${percent(region.x)} y ${percent(region.y)} w ${percent(region.w)} h ${percent(region.h)}`, `> Region quote: page ${pageNumber} x ${percent(region.x)} y ${percent(region.y)} w ${percent(region.w)} h ${percent(region.h)}`))
          }
          setPopover(null)
          return
        }
        // A formula pick quotes the selected glyphs, not the whole expression;
        // a text pick quotes what the user sees, not the Markdown source.
        const text = String(popover.glyph || popover.selected || popover.quote || '').trim()
        if (text === '') { setPopover(null); return }
        if (actions()) actions().insertQuote(text)
        else void navigator.clipboard?.writeText(text)
        setPopover(null)
        window.getSelection()?.removeAllRanges()
      }, [popover, actions])

      const saveComment = useCallback(async (draft) => {
        if (!draft) return
        const saveKey = String(draft.start) + ':' + String(draft.end) + ':' + String(draft.note ?? '')
        if (lastSaved.current === saveKey) return
        lastSaved.current = saveKey
        const glyphText = String(draft.glyph ?? draft.prefix ?? '').trim()
        const effectiveQuote = String(
          draft.quote || source.slice(draft.start, draft.end) || glyphText || '',
        ).trim()
        if (effectiveQuote === '') {
          setPanel({ ...draft, mode: draft.mode ?? 'compose', error: L('选区为空，请重新选择文字', 'Empty selection: pick some text again') })
          return
        }
        draft = { ...draft, quote: effectiveQuote }
        const line = source.slice(0, draft.start).split('\n').length
        const result = await post('/doc-annotation/save', {
          path,
          annotation: {
            quote: effectiveQuote,
            note: draft.note ?? '',
            prefix: glyphText,
            suffix: glyphText !== '' ? String(Number.isInteger(draft.ordinal) ? draft.ordinal : 0) : '',
            start: draft.start,
            end: draft.end,
            line,
            address: props.resourceAddress,
            status: 'draft',
          },
        })
        if (result.error) {
          setPanel({ ...draft, mode: draft.mode ?? 'compose', error: L(`保存失败：${result.error}`, `Save failed: ${result.error}`) })
          return
        }
        const block = commentBlock(result.annotation)
        // The composer's editor actions are not reachable from this seat; the
        // dock's send button submits the collected comments instead.
        // Two view instances can share one annotation: the persistent insert
        // record is the only guard they both see, so claim the id first.
        if (!result.existing && !insertedBlocks.has(result.annotation.id)) {
          insertedBlocks.add(result.annotation.id)
          if (actions()) actions().insertQuote(block)
        }
        setPanel(null)
        await refresh()
        window.getSelection()?.removeAllRanges()
      }, [source, actions, path])

      const openPanel = useCallback((annotation) => {
        setPanel({ mode: 'view', annotation, note: '' })
      }, [])

      /** Recall an archived or resolved annotation for another round. */
      const continueDiscussion = useCallback(async (annotation) => {
        if (!annotation) return
        await post('/doc-annotation/status', { path, ids: [annotation.id], status: 'draft' })
        setPanel({ mode: 'view', annotation: { ...annotation, status: 'draft' }, reply: '', focusReply: true })
        await refresh()
      }, [path])

      /** Append a reply to the open annotation's thread. */
      const addReply = useCallback(async () => {
        const text = (panel?.reply ?? '').trim()
        const annotation = panel?.annotation
        if (text === '' || !annotation) return
        const result = await post('/doc-annotation/reply', { path, id: annotation.id, text, by: 'user' })
        if (result.error) {
          setPanel({ ...panel, error: L(`回复失败：${result.error}`, `Reply failed: ${result.error}`) })
          return
        }
        setPanel({ mode: 'view', annotation: result.annotation, reply: '' })
        await refresh()
      }, [panel, path])

      /** Save an edited note on an existing annotation, keeping its anchor. */      const saveEdit = useCallback(async (draft) => {
        const annotation = draft?.annotation
        if (!annotation) return
        const result = await post('/doc-annotation/save', {
          path,
          annotation: {
            id: annotation.id,
            quote: annotation.quote,
            note: draft.note ?? '',
            start: annotation.start,
            end: annotation.end,
            line: annotation.line,
            address: annotation.address,
            status: annotation.status,
          },
        })
        if (result.error) {
          setPanel({ ...draft, error: L(`保存失败：${result.error}`, `Save failed: ${result.error}`) })
          return
        }
        setPanel({ mode: 'view', annotation: result.annotation })
        await refresh()
      }, [path])

      const settle = useCallback(async (annotation, status) => {
        await post('/doc-annotation/status', { path, ids: [annotation.id], status })
        setPanel(null)
        await refresh()
      }, [path])

      const popoverNode = popover
        ? h('div', {
          key: 'popover',
          'data-annotation-popover': '1',
          style: {
            position: 'fixed', left: popover.x, top: popover.y, zIndex: 60,
            display: 'flex', gap: 6, padding: '4px 6px', borderRadius: 8,
            background: C.panel,
            border: '1px solid ' + C.border,
            boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
          },
          onMouseDown: (event) => event.preventDefault(),
        },
        h('button', { type: 'button', style: buttonStyle, onClick: quoteSelection }, T.quote),
        h('button', {
          key: 'comment',
          type: 'button',
          style: buttonStyle,
          onClick: () => {
            if (popover.kind === 'page' || popover.kind === 'region') {
              // Word/PDF: the page view owns the rect, it only needed the cue.
              pageCompose.current?.()
              setPopover(null)
              return
            }
            // Compose in the docked panel, never over the text being annotated.
            setPanel({
              mode: 'compose',
              quote: (popover.quote || source.slice(popover.start, popover.end)).trim(),
              glyph: popover.glyph ?? '',
              ordinal: Number.isInteger(popover.ordinal) ? popover.ordinal : 0,
              start: popover.start,
              end: popover.end,
              note: '',
            })
            setPopover(null)
          },
        }, T.comment))
        : null

      const panelNode = panel
        ? h('div', {
          key: 'panel',
          style: Object.assign({
            flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '58%', overflow: 'auto',
            padding: '10px 14px', borderTop: '1px solid ' + C.border,
            background: C.card, fontSize: 13, lineHeight: 1.5,
          }, rootStyle()),
        },
        h('div', { key: 'head', style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('span', { style: { opacity: 0.7 } },
            panel.mode === 'compose'
              ? T.comment
              : `${T.comment} · ${statusLabel(panel.annotation.status)}`),
          h('span', { style: { flex: 1 } }),
          h('button', {
            type: 'button', style: buttonStyle,
            onClick: () => { setPanel(null) },
          }, T.close)),
        h('blockquote', {
          key: 'quote',
          style: { margin: 0, paddingLeft: 8, borderLeft: '2px solid ' + C.border, opacity: 0.8, maxHeight: 60, overflow: 'auto' },
        }, (panel.mode === 'compose'
          ? (panel.glyph || panel.quote)
          : (panel.annotation.prefix || panel.annotation.quote)).slice(0, 300)),
        panel.error
          ? h('div', {
            key: 'error',
            style: { fontSize: 11, color: 'var(--dsw-alias-state-warn-primary, #b3261e)' },
          }, panel.error)
          : null,
        panel.mode === 'compose' || panel.mode === 'edit'
          ? h('div', { key: 'compose', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            h('textarea', {
              key: 'note',
              autoFocus: true,
              placeholder: T.placeholder,
              value: panel.note ?? '',
              onChange: (event) => setPanel({ ...panel, note: event.target.value }),
              onKeyDown: (event) => {
                // Enter saves, Shift+Enter keeps a newline (the Save button stays).
                if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.nativeEvent?.isComposing) {
                  event.preventDefault()
                  if (panel.mode === 'edit') saveEdit(panel)
                  else saveComment(panel)
                }
              },
              rows: 4,
              style: {
                width: '100%', height: 104, minHeight: 104, maxHeight: 240, flexShrink: 0, resize: 'vertical', fontSize: 13, padding: 8,
                borderRadius: 6, border: '1px solid ' + C.border, background: C.panel, color: C.text,
              },
            }),
            (panel.note ?? '') === ''
              ? h('div', { key: 'hint', style: { fontSize: 11, opacity: 0.5, textAlign: 'right', marginTop: -4 } }, T.saveHint)
              : null,
            h('div', { key: 'actions', style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
              h('button', {
                type: 'button', style: buttonStyle,
                onClick: () => { setPanel(panel.mode === 'edit' ? { mode: 'view', annotation: panel.annotation } : null) },
              }, T.cancel),
              h('button', {
                type: 'button', style: buttonStyle,
                onClick: () => (panel.mode === 'edit' ? saveEdit(panel) : saveComment(panel)),
              }, T.save)))
          : h('div', { key: 'view', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            h('div', { key: 'note', style: { whiteSpace: 'pre-wrap' } }, panel.annotation.note || '—'),
            (panel.annotation.replies ?? []).length > 0
              ? h('div', { key: 'thread', style: { display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 140, overflow: 'auto' } },
                (panel.annotation.replies ?? []).map(reply => h('div', {
                  key: reply.id,
                  style: {
                    padding: '5px 8px', borderRadius: 6, whiteSpace: 'pre-wrap',
                    background: reply.by === 'agent' ? C.panel : 'transparent',
                    borderLeft: '2px solid ' + (reply.by === 'agent' ? C.border : C.borderSoft),
                    opacity: reply.by === 'agent' ? 0.95 : 0.85,
                  },
                }, h('div', { style: { fontSize: 11, opacity: 0.6, marginBottom: 2 } },
            reply.by === 'agent' ? 'AI' : L('我', 'me'), ' · ', String(reply.at ?? '').slice(11, 16)),
                reply.text)))
              : null,
            (() => {
              const rows = timelineOf(panel.annotation)
              if (rows.length === 0) return null
              return h('details', { key: 'timeline', style: { fontSize: 11, opacity: 0.75 } },
                h('summary', { style: { cursor: 'pointer' } }, `${T.timeline} (${rows.length})`),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4, paddingLeft: 4 } },
                  rows.map((row, index) => h('div', { key: `tl${index}` },
                    h('span', { style: { opacity: 0.6, marginRight: 6 } }, stamp(row.at)),
                    row.text))))
            })(),
            h('textarea', {
              key: 'reply',
              autoFocus: panel.focusReply === true,
              placeholder: T.replyPlaceholder,
              value: panel.reply ?? '',
              onChange: (event) => setPanel({ ...panel, reply: event.target.value }),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.nativeEvent?.isComposing) {
                  event.preventDefault()
                  addReply()
                }
              },
              style: {
                width: '100%', minHeight: 40, maxHeight: 120, resize: 'vertical', fontSize: 13, padding: 8,
                borderRadius: 6, border: '1px solid ' + C.border, background: C.panel, color: C.text,
              },
            }),
            (panel.reply ?? '') === ''
              ? h('div', { key: 'reply-hint', style: { fontSize: 11, opacity: 0.5, textAlign: 'right', marginTop: -4 } }, T.replyHint)
              : null,
            h('div', { key: 'actions', style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
              h('button', { type: 'button', style: buttonStyle, onClick: () => addReply() }, T.reply),
              h('button', {
                type: 'button', style: buttonStyle,
                onClick: () => setPanel({ mode: 'edit', annotation: panel.annotation, note: panel.annotation.note ?? '' }),
              }, T.edit),
              panel.annotation.status === 'archived' || panel.annotation.status === 'resolved'
                ? h('button', {
                  type: 'button', style: buttonStyle,
                  onClick: () => continueDiscussion(panel.annotation),
                }, T.continueDiscussion)
                : h('button', {
                  type: 'button', style: buttonStyle,
                  onClick: () => settle(panel.annotation, 'archived'),
                }, T.resolve),
              h('button', {
                type: 'button',
                style: buttonStyle,
                onClick: async () => {
                  await post('/doc-annotation/delete', { path, ids: [panel.annotation.id] })
                  removeCommentBlock(panel.annotation.id)
                  setPanel(null)
                  await refresh()
                },
              }, T.remove))))
        : null

      const textBody = loaded.status === 'failed'
        ? h('div', { key: 'failed', style: { opacity: 0.75, fontSize: 13, lineHeight: 1.6, wordBreak: 'break-all' } },
          h('div', null, L(`读取失败：${loaded.error || '未知错误'}`, `Read failed: ${loaded.error || 'unknown error'}`)),
          h('button', {
            type: 'button',
            style: Object.assign({ marginTop: 8 }, buttonStyle),
            onClick: () => { try { props.content?.reload?.() } catch { /* no reload handle */ } },
          }, L('重试', 'Retry')))
        : source === ''
          ? h('div', { key: 'loading', style: { opacity: 0.6, fontSize: 12, wordBreak: 'break-all' } },
            L(`读取中… kind=${content?.kind ?? 'none'} addr=${address ?? 'none'}`, `Loading… kind=${content?.kind ?? 'none'} addr=${address ?? 'none'}`))
          : (() => {
            try {
              // Archived annotations stay out of the body, except the one being
              // jumped to: it must exist to be scrolled to and flashed.
              if (isTable) return renderDelimited(source, extension === 'tsv' ? '\t' : ',')
              // Markdown is rendered by markdown-it + KaTeX — the same engines
              // the built-in preview uses — instead of the hand-written parser.
              if (isMarkdown) {
                if (mdFailed !== '') {
                  return h('div', { key: 'md-error', style: { fontSize: 12, opacity: 0.75 } },
                    L(`Markdown 渲染失败：${mdFailed}`, `Markdown failed: ${mdFailed}`))
                }
                return h('div', { key: 'md', ref: mdRoot, className: 'doc-annotation-md' })
              }
              // While a comment is being written the DOM selection is gone, so
              // draw the pending range ourselves: the highlight must not vanish.
              const composing = panel && panel.mode === 'compose'
                && Number.isInteger(panel.start) && Number.isInteger(panel.end)
                && panel.end > panel.start
                && source.slice(panel.start, panel.end).trim() !== ''
                ? [{ id: '__draft__', start: panel.start, end: panel.end, status: 'draft', line: 0, note: '', quote: '' }]
                : []
              const visible = annotations.filter(annotation => annotation.status !== 'archived' || annotation.id === props.focusId)
              return renderDocument(source, visible.concat(composing), (annotation, event) => {
              if (annotation && annotation.id === '__draft__') return
              openPanel(annotation, event)
              })
            } catch (error) {
              return h('div', { key: 'render-error', style: { fontSize: 12, opacity: 0.75 } },
                L(`解析失败：${String(error?.message ?? error)}`, `Parse failed: ${String(error?.message ?? error)}`))
            }
          })()

      // Office and PDF files keep their own page renderer; the text path above
      // stays untouched for Markdown and plain text.
      // Office documents are converted to PDF on the host and rendered by
      // pdf.js, so one view supports both word selection and region framing —
      // the split between a page image and a text mode is gone.
      const officePdfUrl = isOffice ? `${apiBase()}/doc-annotation/pdf?path=${encodeURIComponent(path)}` : undefined

      const body = isImage
        ? h(ImagePane, { path, resourceAddress: props.resourceAddress, annotations, onOpen: openPanel, onClose: () => setPanel(null), onComment: (block) => { if (actions()) actions().insertQuote(block) }, registerCompose: (fn) => { pageCompose.current = fn }, onSelectRegion: (point) => setPopover({ kind: 'region', quote: '', x: point.x, y: point.y, region: point.rect, page: point.page }), onDismissStrip: () => setPopover(null) })
        : (isOffice || isPdf)
        ? h(PdfPane, { path, pdfUrl: officePdfUrl, annotations, onOpen: openPanel, onClose: () => setPanel(null), onComment: (block) => { if (actions()) actions().insertQuote(block) }, registerCompose: (fn) => { pageCompose.current = fn }, onSelectQuote: (selection) => setPopover({ kind: 'page', quote: selection.quote, x: selection.x, y: selection.y }), onSelectRegion: (point) => setPopover({ kind: 'region', quote: '', x: point.x, y: point.y, region: point.rect, page: point.page }), onDismissStrip: () => setPopover(null) })
        : textBody
      return h('div', {
        style: Object.assign({ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }, rootStyle()),
      },
      h('div', {
        key: 'scroll',
        ref: (element) => { rootRef.current = element; props.scrollportRef?.(element) },
        style: { flex: '1 1 auto', minHeight: 0, overflow: 'auto', position: 'relative', padding: '18px 22px 24px', fontSize: 15, lineHeight: 1.7, display: 'flex', flexDirection: 'column' },
      },
      h('div', {
        key: 'bar',
        style: { position: 'sticky', top: 0, zIndex: 5, display: 'flex', justifyContent: 'flex-end', gap: 4, padding: '2px 0 6px' },
      },
      iconButton('switch-file', T.switchFile, () => props.onClear?.()),
      iconButton('annotations', `${T.tab} (${annotations.length})`, () => props.onOpenAnnotations?.(), String(annotations.length))),
      h('div', {
        key: 'doc',
        'data-annotation-doc': props.pathOverride || pathOf(address),
        style: { width: '100%', maxWidth: 900, minWidth: 0, margin: '0 auto', height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflowX: 'hidden', boxSizing: 'border-box' },
      }, body)),
      panelNode,
      popoverNode)
    }

    /** The block a comment inserts into the composer. */
    function commentBlock(annotation) {
      const head = `## User Comment · ${annotation.id}`
      const lines = [
        head,
        (annotation.kind === 'region' ? L(`第 ${annotation.page} 页`, `page ${annotation.page}`) : L(`第 ${annotation.line} 行`, `line ${annotation.line}`)),
        `Quote: ${String(annotation.prefix || annotation.quote).replace(/\s+/g, ' ')}`,
        `Comment: ${annotation.note || L(L('(无备注)', '(no note)'), '(no note)')}`,
      ]
      return lines.join('\n')
    }

    function statusLabel(status) {
      if (status === 'draft') return T.statusDraft
      if (status === 'sent') return T.statusSent
      if (status === 'resolved') return T.statusResolved
      if (status === 'archived') return T.statusArchived
      return T.statusStale
    }

    /** Compact local timestamp for a stored ISO string. */
    function stamp(iso) {
      if (typeof iso !== 'string' || iso.length < 16) return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => String(value).padStart(2, '0')
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    /**
     * Every dated event on one annotation, oldest first.
     * @param annotation - stored annotation.
     * @returns the timeline rows.
     */
    function timelineOf(annotation) {
      if (!annotation) return []
      const rows = []
      if (stamp(annotation.createdAt) !== '') rows.push({ at: annotation.createdAt, text: T.tlCreated })
      if (stamp(annotation.sentAt) !== '') rows.push({ at: annotation.sentAt, text: T.tlSent })
      for (const reply of annotation.replies ?? []) {
        if (stamp(reply.at) === '') continue
        rows.push({ at: reply.at, text: L(`AI：${String(reply.text ?? '').slice(0, 40)}`, `me: ${String(reply.text ?? '').slice(0, 40)}`) })
      }
      if (stamp(annotation.resolvedAt) !== '' && annotation.status === 'resolved') rows.push({ at: annotation.resolvedAt, text: T.tlResolved })
      if (stamp(annotation.archivedAt) !== '' && annotation.status === 'archived') rows.push({ at: annotation.archivedAt, text: T.tlArchived })
      return rows.sort((a, b) => String(a.at).localeCompare(String(b.at)))
    }

    /** One muted line summarising an annotation's history for the list. */
    function timelineSummary(annotation) {
      const parts = []
      if (stamp(annotation.createdAt) !== '') parts.push(`${T.tlCreated} ${stamp(annotation.createdAt)}`)
      const replies = (annotation.replies ?? []).length
      if (replies > 0) parts.push(L(`${replies} 次回复`, `${replies} replies`))
      if (annotation.status === 'archived' && stamp(annotation.archivedAt) !== '') parts.push(`${T.tlArchived} ${stamp(annotation.archivedAt)}`)
      else if (annotation.status === 'resolved' && stamp(annotation.resolvedAt) !== '') parts.push(`${T.tlResolved} ${stamp(annotation.resolvedAt)}`)
      return parts.join(' · ')
    }

    /** Small icon-button shell matching the host toolbar controls. */
    function iconButton(name, title, onClick, badge) {
      const glyphs = {
        'switch-file': [h('path', { key: 'a', d: 'M4 2.5h5l3 3v8h-8z' }), h('path', { key: 'b', d: 'M9 2.5v3h3' })],
        annotations: [h('path', { key: 'a', d: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z' })],
        comment: [h('path', { key: 'a', d: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z' }), h('path', { key: 'b', d: 'M5 6h6M5 8h4' })],
        // A sheet being written on: the mark lives on the page, not in a bubble.
        'annotate-doc': [
          h('path', { key: 'a', d: 'M2.6 2.2h6.1L11.2 4.7v1.9' }),
          h('path', { key: 'b', d: 'M8.7 2.2v2.5h2.5' }),
          h('path', { key: 'c', d: 'M2.6 2.2v11.6h5.1' }),
          h('path', { key: 'd', d: 'M4.6 6.2h3.6M4.6 8.4h3.6M4.6 10.6h2' }),
          h('path', { key: 'e', d: 'M8.9 12.9l3.9-3.9 1.1 1.1-3.9 3.9-1.5.3z' }),
        ],
      }
      return h('button', {
        key: name,
        type: 'button',
        title,
        'aria-label': title,
        onClick,
        style: {
          position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 24, height: 24, padding: 0, borderRadius: 6, cursor: 'pointer',
          border: '1px solid transparent', background: 'transparent', color: C.text,
        },
      },
      h('svg', {
        viewBox: '0 0 16 16', width: 15, height: 15, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.3, strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true,
      }, glyphs[name] ?? glyphs.comment),
      badge !== undefined && Number(badge) > 0
        ? h('span', {
          key: 'badge',
          style: {
            position: 'absolute', top: -2, right: -2, minWidth: 12, height: 12, padding: '0 3px',
            borderRadius: 6, fontSize: 9, lineHeight: '12px', textAlign: 'center',
            background: C.control, border: '1px solid ' + C.border,
          },
        }, badge)
        : null)
    }

    const buttonStyle = {
      padding: '4px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 12,
      border: '1px solid ' + C.border,
      background: C.control,
      color: C.text,
      colorScheme,
    }

    // ------------------------------------------------------------ the tab

    /** The most recent session id seen by the composer dock. */
    let lastSessionId = ''

    /** Last document address anyone opened, so the list can go back to it. */
    let lastDocumentAddress = ''

    function AnnotationsTab(props) {
      const [, force] = useState(0)
      useEffect(() => subscribe('*', () => force(n => n + 1)), [])
      useEffect(() => { if (store.status === 'idle') refresh() }, [])
      const sessionId = props.sessionId ?? lastSessionId
      const [showArchived, setShowArchived] = useState(false)
      const [groupByFile, setGroupByFile] = useState(false)
      const all = allAnnotations()
      const archivedCount = all.filter(row => row.annotation.status === 'archived').length
      const rows = showArchived ? all : all.filter(row => row.annotation.status !== 'archived')
      const openActive = h('div', { key: 'head', style: Object.assign({ padding: '8px 12px 0', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }, rootStyle()) },
        h('button', { type: 'button', style: buttonStyle, title: L('回到上一个文档（多级后退）', 'Back to the previous document (multi-step history)'), onClick: () => props.onOpenActive?.() },
          L('返回', 'Back')),
        archivedCount > 0
          ? h('button', {
            type: 'button', style: buttonStyle,
            onClick: () => setShowArchived(value => !value),
          }, showArchived ? `${T.hideArchived} (${archivedCount})` : `${T.showArchived} (${archivedCount})`)
          : null,
        h('label', {
          style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, opacity: 0.75, cursor: 'pointer' },
        },
        h('input', {
          type: 'checkbox',
          checked: groupByFile,
          onChange: (event) => setGroupByFile(event.target.checked),
        }),
        T.groupByFile))
      if (rows.length === 0) {
        return h('div', { style: Object.assign({ display: 'flex', flexDirection: 'column', gap: 10 }, rootStyle()) },
          openActive,
          h('div', { style: { padding: '0 16px', opacity: 0.65, fontSize: 13 } }, T.empty))
      }
      const renderRow = ({ path, annotation }) => h('div', {
        key: `${path}:${annotation.id}`,
        style: {
          padding: 10, borderRadius: 8, fontSize: 13, lineHeight: 1.55,
          border: '1px solid ' + C.borderSoft,
          background: C.card,
        },
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, opacity: 0.7, fontSize: 12 } },
        h('span', null, `${path.split(/[\\/]/).pop()} · ${annotation.kind === 'region' ? L(`第 ${annotation.page} 页`, `page ${annotation.page}`) : `${annotation.line} 行`}`),
        h('span', null, statusLabel(annotation.status))),
      h('div', { style: { margin: '6px 0', opacity: 0.8, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } },
        annotation.kind === 'region'
          ? L(`区域 x ${Math.round(annotation.rect.x * 100)}% y ${Math.round(annotation.rect.y * 100)}% · ${Math.round(annotation.rect.w * 100)}%×${Math.round(annotation.rect.h * 100)}%`, `region x ${Math.round(annotation.rect.x * 100)}% y ${Math.round(annotation.rect.y * 100)}% · ${Math.round(annotation.rect.w * 100)}%×${Math.round(annotation.rect.h * 100)}%`)
          : annotation.quote),
      h('div', null, annotation.note || '—'),
      h('div', { style: { marginTop: 4, fontSize: 11, opacity: 0.6 } }, timelineSummary(annotation)),
      h('div', { style: { display: 'flex', gap: 6, marginTop: 8 } },
        h('button', {
          type: 'button', style: buttonStyle,
          onClick: () => {
            const address = annotation.address || `dsh-resource://file/session/${sessionId}/${encodeURI(path)}`
            props.onOpen?.(address, annotation.id)
          },
        }, L('跳转', 'Jump')),
        h('button', {
          type: 'button', style: buttonStyle,
          onClick: async () => {
            const next = annotation.status === 'archived' || annotation.status === 'resolved' ? 'draft' : 'archived'
            await post('/doc-annotation/status', { path, ids: [annotation.id], status: next })
            await refresh()
          },
        }, annotation.status === 'archived' || annotation.status === 'resolved' ? T.continueDiscussion : T.resolve),
        h('button', { type: 'button', style: buttonStyle, onClick: async () => { await post('/doc-annotation/delete', { path, ids: [annotation.id] }); removeCommentBlock(annotation.id); await refresh() } }, T.remove)))

      // Grouped view: one section per file, in stored order.
      const body = groupByFile
        ? (() => {
          const groups = new Map()
          for (const row of rows) {
            if (!groups.has(row.path)) groups.set(row.path, [])
            groups.get(row.path).push(row)
          }
          return Array.from(groups.entries()).map(([filePath, fileRows]) => h('div', {
            key: `group:${filePath}`,
            style: { display: 'flex', flexDirection: 'column', gap: 8 },
          },
          h('div', { style: { fontSize: 11, opacity: 0.65, margin: '6px 2px 0' } },
            `${filePath} · ${fileRows.length}`),
          fileRows.map(renderRow)))
        })()
        : rows.map(renderRow)

      return h('div', { style: Object.assign({ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8, overflow: 'auto', height: '100%' }, rootStyle()) },
        openActive,
        body)
    }

    // ------------------------------------------------------------ the dock

    /** One automatic reopen per page load. */
    let autoOpened = false

    /** Composer actions per session, so the renderer can insert quotes. */
    const actionsBySession = new Map()

    function inputActionsFor(sessionId) {
      return actionsBySession.get(sessionId)
    }

    /** One-line description of a parked annotation for the dock list. */
    /**
     * Annotation ids already inserted into the composer. Persisted because the
     * composer keeps its text across restarts: an in-memory guard would insert
     * the same block again after every reload.
     */
    const insertedMemory = new Set()
    const insertedBlocks = {
      key() { return 'doc-annotation-inserted' },
      read() {
        try {
          const raw = window.localStorage.getItem(this.key())
          const list = raw === null ? [] : JSON.parse(raw)
          return Array.isArray(list) ? list : []
        } catch { return [] }
      },
      has(id) { return insertedMemory.has(id) || this.read().includes(id) },
      add(id) {
        insertedMemory.add(id)
        try {
          const list = this.read()
          if (list.includes(id)) return
          list.push(id)
          window.localStorage.setItem(this.key(), JSON.stringify(list))
        } catch { /* storage full or denied */ }
      },
      remove(id) {
        insertedMemory.delete(id)
        try {
          const list = this.read().filter(entry => entry !== id)
          window.localStorage.setItem(this.key(), JSON.stringify(list))
        } catch { /* storage full or denied */ }
      },
    }

    /** Current composer text per session, mirrored from the dock. */
    const draftTextBySession = new Map()

    /** Remove one comment block from the composer text, keeping the rest. */
    function stripCommentBlock(text, marker) {
      const start = text.indexOf(marker)
      if (start < 0) return text
      const lineStart = text.lastIndexOf('\n', start - 1) + 1
      const nextMarker = text.indexOf('\n## User Comment · ', start + marker.length)
      const end = nextMarker >= 0 ? nextMarker : text.length
      const head = text.slice(0, lineStart).replace(/\n+$/, '')
      const tail = text.slice(end).replace(/^\n+/, '')
      const joined = head === '' ? tail : tail === '' ? head : head + '\n\n' + tail
      return joined.replace(/\n{3,}/g, '\n\n').trimEnd()
    }

    /**
     * Deleting an unsent annotation must also drop its quote from the composer:
     * a blue block without an annotation is a ghost the user cannot explain.
     */
    function removeCommentBlock(annotationId) {
      const id = String(annotationId ?? '')
      if (id === '') return
      const marker = '## User Comment · ' + id
      for (const [session, inputActions] of actionsBySession) {
        const current = String(draftTextBySession.get(session) ?? '')
        if (!current.includes(marker)) continue
        const next = stripCommentBlock(current, marker)
        try { inputActions?.setDraft?.(next) } catch { /* composer unavailable */ }
        draftTextBySession.set(session, next)
        break
      }
      insertedBlocks.remove(id)
    }

    function summariseRow(row) {
      const where = row.annotation.kind === 'region'
        ? L(`第 ${row.annotation.page ?? 1} 页`, `page ${row.annotation.page ?? 1}`)
        : L(`第 ${row.annotation.line ?? 0} 行`, `line ${row.annotation.line ?? 0}`)
      const text = String(row.annotation.quote ?? row.annotation.note ?? '').replace(/\s+/g, ' ').slice(0, 36)
      const name = String(row.path ?? '').split(/[\\/]/).pop()
      return `${name} · ${where} · ${text || L('(无摘录)', '(no excerpt)')}`
    }

    /** Render the dock, surfacing a throw instead of vanishing silently. */
    function DockSafe(props) {
      try {
        return Dock(props)
      } catch (error) {
        const text = String(error?.message ?? error)
        return h('div', { style: { fontSize: 11, color: '#c0392b', padding: '2px 10px' } }, L('批注坞渲染失败：', 'Annotation dock failed to render: ') + text)
      }
    }

    function Dock(props) {
      const { inputActions, useInput } = props
      const sessionId = props.sessionId ?? props.session?.id ?? ''
      if (sessionId) {
        // The annotated view's address is module-level so the dock and the guide
        // entry can open it. Crossing into another Session must not carry the
        // previous document over: the panes of the two Sessions are separate.
        if (lastSessionId !== '' && lastSessionId !== sessionId) {
          view.address = ''
          view.focusId = ''
        }
        lastSessionId = sessionId
      }
      useEffect(() => {
        if (!sessionId || !inputActions) return undefined
        actionsBySession.set(sessionId, inputActions)
        return () => { if (actionsBySession.get(sessionId) === inputActions) actionsBySession.delete(sessionId) }
      }, [sessionId, inputActions])

      const draft = useInput ? useInput(s => s.draft) : ''
      if (sessionId) draftTextBySession.set(sessionId, String(draft ?? ''))
      const phase = useInput ? useInput(s => s.phase) : 'plain'
      const [, force] = useState(0)
      useEffect(() => subscribe('*', () => force(n => n + 1)), [])
      useEffect(() => { if (store.status === 'idle') refresh() }, [])

      const [hidden, setHidden] = useState(false)
      // Switch state: on inserts the blocks, off parks them as drafts.
      const [insertOn, setInsertOn] = useState(true)
      const [expanded, setExpanded] = useState(false)
      const [chosen, setChosen] = useState(new Set())
      const [sendError, setSendError] = useState('')
      const pending = allAnnotations().filter(row => row.annotation.status === 'draft')
      const previousPhase = useRef(phase)
      const previousDraft = useRef(draft)

      useEffect(() => {
        const wasSending = previousPhase.current === 'sending'
        const nowSending = phase === 'sending'
        previousPhase.current = phase
        previousDraft.current = draft
        if (!nowSending || wasSending) return
        // Unchecked means "not with this message": those stay drafts instead of
        // being marked sent.
        if (!insertOn || pending.length === 0) return
        void (async () => {
          for (const row of pending) {
            if (store.settings.clearOnSend) await post('/doc-annotation/delete', { path: row.path, ids: [row.annotation.id] })
            else await post('/doc-annotation/status', { path: row.path, ids: [row.annotation.id], status: 'sent' })
          }
          await refresh()
        })()
      }, [phase, pending.length, draft])

      useEffect(() => {
        if (autoOpened) return
        if (store.status !== 'ready') return
        const first = allAnnotations().find(row => row.annotation.address)
        if (!first) return
        autoOpened = true
        props.onAutoOpen?.(first.annotation.address)
      }, [store.status])

      useEffect(() => { if (pending.length > 0) setHidden(false) }, [pending.length])

      // One row, always rendered. The pending extras are chosen by a boolean
      // instead of an early return: an early return is what made the whole dock
      // disappear whenever annotations were queued.


      const showPending = pending.length > 0 && !hidden
      const delivery = store.lastDelivery
      const receipt = delivery && typeof delivery.at === 'string'
        ? L(L(`上一条消息已附带 ${delivery.count} 条批注 · ${delivery.at.slice(11, 16)}`, `Previous message carried ${delivery.count} annotation(s) · ${delivery.at.slice(11, 16)}`), `Previous message carried ${delivery.count} annotation(s) · ${delivery.at.slice(11, 16)}`)
        : T.annotatedView

      // Insertion happens once, at save time, in the annotation view
      // (`props.onComment`). The dock must never insert: doing it here as well
      // is what produced two identical quote blocks per annotation.
      const toggleRow = (row) => {
        const id = row.annotation.id
        const wasChosen = chosen.has(id)
        setChosen((current) => {
          const next = new Set(current)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
        if (wasChosen) setInsertOn(false)
        else setInsertOn(true)
      }
      const masterSwitch = () => {
        const next = !insertOn
        setInsertOn(next)
        setChosen(next ? new Set(pending.map(row => row.annotation.id)) : new Set())
      }
      const listRows = pending.map((row) => h('label', {
        key: row.annotation.id,
        style: { display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '0' },
      },
      h('input', {
        type: 'checkbox',
        checked: chosen.has(row.annotation.id),
        onChange: () => toggleRow(row),
        style: { width: 12, height: 12, cursor: 'pointer', margin: 0 },
      }),
      h('span', {
        style: { opacity: 0.8, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }, summariseRow(row))))
      return h('div', {
        style: Object.assign({
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '2px 8px', margin: '0 0 4px',
          fontSize: 11, borderRadius: 6, color: C.text,
        }, rootStyle()),
      },
      showPending
        ? h('label', { key: 'switch', style: { display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' } },
          h('input', {
            type: 'checkbox',
            checked: insertOn,
            onChange: masterSwitch,
            style: { width: 12, height: 12, cursor: 'pointer', margin: 0 },
          }),
          h('span', { style: { fontWeight: insertOn ? 600 : 400, opacity: insertOn ? 1 : 0.6 } },
            insertOn ? T.insertOn : T.insertOff))
        : h('span', { key: 'entry-label', style: { opacity: 0.6 } }, receipt),
      showPending
        ? h('span', { key: 'hint', style: { flex: 1, opacity: 0.55 } },
          sendError || (insertOn ? T.insertHintOn : T.insertHintOff))
        : h('span', { key: 'spacer', style: { flex: 1 } }),
      showPending
        ? h('button', {
          key: 'list',
          type: 'button',
          title: expanded ? T.hideList : `${T.showList} (${pending.length})`,
          style: {
            background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit',
            opacity: 0.55, padding: '1px 7px', fontSize: 13, lineHeight: '18px', fontWeight: 500,
          },
          onClick: () => {
            const next = !expanded
            setExpanded(next)
            if (next) setChosen(new Set(pending.map(row => row.annotation.id)))
          },
        }, expanded ? 'v' : '>')
        : null,
      iconButton('annotate-doc', T.annotatedView, () => props.onOpenAnnotated?.()),
      showPending && expanded
        ? h('div', {
          key: 'list-body',
          style: { flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 1, marginTop: 2 },
        }, listRows)
        : null)
    }

    // ------------------------------------------------- document tab state

    /** Address of the file the annotated document tab should show. */
    const view = { address: '', focusId: '', listeners: new Set() }

    /** Addresses visited before the current one, newest last. */
    const viewHistory = []

    /**
     * Switch the document tab to an address and notify mounted bodies.
     * @param address - document address.
     * @param focusId - annotation to scroll to and flash, when jumping.
     * @param record - whether this move joins the back stack.
     */
    function openView(address, focusId, record = true) {
      const next = typeof address === 'string' ? address : ''
      if (record && next !== '' && view.address !== '' && next !== view.address) {
        viewHistory.push(view.address)
        if (viewHistory.length > 50) viewHistory.shift()
      }
      if (next !== '') lastDocumentAddress = next
      view.address = next
      view.focusId = typeof focusId === 'string' ? focusId : ''
      for (const listener of view.listeners) listener()
    }

    /**
     * Step back one document.
     * @returns true when a previous document was restored.
     */
    function goBackView() {
      const previous = viewHistory.pop()
      if (previous === undefined || previous === '') return false
      openView(previous, '', false)
      return true
    }

    /**
     * Self-loading document body for our own tab.
     *
     * The built-in preview keeps its own renderer; this tab reads the file and
     * renders it with our Markdown pass so highlights and the selection popover
     * live in our own DOM.
     */
    function DocPane(props) {
      const [, force] = useState(0)
      useEffect(() => {
        const listener = () => force(n => n + 1)
        view.listeners.add(listener)
        return () => view.listeners.delete(listener)
      }, [])
      // Opening the tab should show the document you have been annotating, not
      // whatever file happened to be open last: prefer a pending annotation,
      // then the most recently annotated file.
      useEffect(() => {
        // A tab that already shows a file keeps it; only the entry page picks
        // the document to show.
        if (props.resourceAddress) return
        const rows = allAnnotations().filter(row => (row.annotation.address ?? '') !== '')
        const pending = rows.find(row => row.annotation.status === 'draft')
        const newest = rows
          .filter(row => row.annotation.status !== 'archived')
          .reduce((best, row) => (best === null || String(row.annotation.createdAt ?? '') > String(best.annotation.createdAt ?? '') ? row : best), null)
        const target = pending ?? newest
        if (target === undefined || target === null) return
        if (target.annotation.address === view.address) return
        openView(target.annotation.address)
      }, [])
      // A resource tab carries its own address in the slot props; only the
      // entry page (opened by kind) falls back to the module-level view state.
      // Using view.address here made every open tab show the same document.
      const address = props.resourceAddress ?? view.address
      const [typed, setTyped] = useState('')
      const [state, setState] = useState({ status: 'idle', text: '', error: '' })
      useEffect(() => {
        if (!address) return undefined
        let cancelled = false
        setState({ status: 'loading', text: '', error: '' })
        void (async () => {
          const relative = pathOf(address)
          let text = ''
          let failure = ''
          // The Host resolves a relative path against the registered workspace
          // roots and reports the workspace-relative form back, which is the key
          // annotations are stored under.
          let keyPath = relative
          // Prefer the Host's absolute-path reader: it answers immediately and
          // never depends on the addressed Session being mounted in this
          // process. Relative workspace paths fall through to the Session read.
          try {
            const response = await fetch(`${apiBase()}/doc-annotation/read?path=${encodeURIComponent(relative)}`)
            const body = await response.json().catch(() => ({}))
            if (response.ok && typeof body.text === 'string') {
              text = body.text
              if (typeof body.relative === 'string' && body.relative !== '') keyPath = body.relative
            } else if (typeof body.error === 'string' && !/absolute/i.test(body.error)) failure = body.error
          } catch { /* ignore and try the Session read */ }
          if (text === '') {
            try {
              text = decodeText(await within(props.readBytes(sessionOf(address), relative), 8000))
            } catch (error) {
              failure = failure || String(error?.message ?? error)
            }
          }
          if (cancelled) return
          if (text === '') setState({ status: 'failed', text: '', error: failure || L('文件内容为空', 'the file is empty'), keyPath: '' })
          else setState({ status: 'ready', text, error: '', keyPath })
        })()
        return () => { cancelled = true }
      }, [address])

      if (!address) {
        return h('div', { style: Object.assign({ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.7 }, rootStyle()) },
          h('div', { style: { opacity: 0.75 } },
            T.pathHint),
          h('div', { style: { display: 'flex', gap: 8 } },
            h('input', {
              value: typed,
              placeholder: L('paper/稿件.md', 'paper/draft.md'),
              onChange: (event) => setTyped(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') props.onOpenPath?.(typed) },
              style: {
                flex: 1, padding: '6px 8px', borderRadius: 6, fontSize: 13, color: C.text,
                border: '1px solid ' + C.border,
                background: 'transparent',
              },
            }),
            h('button', { type: 'button', style: buttonStyle, onClick: () => props.onOpenPath?.(typed) }, L('打开', 'Open'))),
          h('div', { style: { opacity: 0.55, fontSize: 12 } }, L(`session=${lastSessionId || '未知'}`, `session=${lastSessionId || 'unknown'}`)))
      }
      if (state.status === 'failed') {
        return h('div', { style: Object.assign({ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }, rootStyle()) },
          h('div', { style: { opacity: 0.85, wordBreak: 'break-all' } }, L(`读取失败：${state.error}`, `Read failed: ${state.error}`)),
          h('button', { type: 'button', style: buttonStyle, onClick: () => openView('') }, T.switchFile))
      }
      if (state.status !== 'ready') {
        return h('div', { style: Object.assign({ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12, opacity: 0.7 }, rootStyle()) },
          h('div', null, L(`读取中… ${address}`, `Loading… ${address}`)),
          h('button', { type: 'button', style: buttonStyle, onClick: () => openView('') }, T.switchFile))
      }
      return h(AnnotatedView, {
        content: { kind: 'text', text: state.text },
        resourceAddress: address,
        pathOverride: state.keyPath || undefined,
        focusId: view.focusId,
        readBytes: props.readBytes,
        onOpenAnnotations: props.onOpenAnnotations,
        onClear: () => openView(''),
        scrollportRef: () => {},
      })
    }

    // ---------------------------------------------------------------- apply

    return {
      inject: ['slots', 'sidebarRightTabs', 'sidebarRight', 'remote', 'remote.workspaceFiles'],
      apply(ctx) {
        // DSH writes the active UI language to <html lang>, so watching that
        // attribute keeps our copy in step with language switches without a
        // reload: every label resolves the language when it renders.
        ctx.effect(() => {
          if (typeof MutationObserver !== 'function' || !document?.documentElement) return undefined
          const observer = new MutationObserver(() => {
            try { emit('*') } catch { /* store not ready yet */ }
          })
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
          return () => observer.disconnect()
        }, 'doc-annotation: language watcher')

        const showDocument = (address, focusId) => {
          openView(address, focusId)
          try { ctx.sidebarRight.openTab('annotated') } catch { /* sidebar not mounted */ }
        }

        // Header action inside the built-in preview: hand the current file to
        // our own document tab.
        ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register({
          name: 'sidebar.right.tab.document.actions',
          id: 'doc-annotation-open',
          order: 10,
        }, (props) => iconButton('comment', T.annotatedView, () => {
          const session = props.session?.id ?? props.sessionId ?? lastSessionId
          if (!session || !props.absolutePath) return
          showDocument(`dsh-resource://file/session/${session}/${encodeURI(props.absolutePath.replace(/\\/g, '/'))}`)
        }))), 'doc-annotation: preview header action')

        // Claim the supported extensions at the highest resolver band, so a file
        // link or a workspace row opens the annotated tab directly instead of the
        // built-in preview. The built-in renderers stay reachable through the
        // viewer dropdown the document header shows once several match.
        // Only formats the built-in preview cannot show as an annotatable page
        // are claimed. Markdown (and the other text formats) stay with the
        // app's own renderer, which draws formulas, images and inline HTML
        // correctly; the annotated view is still one click away in the header.
        const ANNOTATED_PATTERNS = [
          '*.pdf',
          '*.docx', '*.doc', '*.odt', '*.rtf',
          '*.pptx', '*.xlsx',
          '*.png', '*.jpg', '*.jpeg', '*.gif', '*.webp', '*.bmp',
        ]
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: ANNOTATED_ID,
          kind: 'annotated',
          patterns: ANNOTATED_PATTERNS,
          priority: 'extension',
          title: (address) => {
            try {
              const name = decodeURIComponent(String(address).split('/').pop() ?? '')
              return name === '' ? T.annotatedView : name
            } catch { return T.annotatedView }
          },
          guide: [{ id: 'annotated', title: () => T.annotatedView }],
        }), 'doc-annotation: annotated tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: ANNOTATED_ID,
        }, (props) => {
          // The tab record is the address source: a resource tab carries the
          // dsh-resource address in contentId, while our own entry tab carries
          // sidebar://annotated and falls back to the module-level view state.
          const info = typeof props.useTabInfo === 'function' ? props.useTabInfo() : null
          const contentId = info?.tab?.contentId
          const resourceAddress = typeof contentId === 'string' && contentId.startsWith('dsh-resource://')
            ? contentId
            : undefined
          return h(DocPane, Object.assign({}, props, {
            resourceAddress,
            readBytes: (sessionId, path, signal) => ctx.remote.workspaceFiles.readBytes(sessionId, path, {}, signal),
            onOpenPath: (typed) => {
              const relative = String(typed ?? '').trim()
              if (!relative || !lastSessionId) return
              showDocument(`dsh-resource://file/session/${lastSessionId}/${encodeURI(relative)}`)
            },
            onOpenAnnotations: () => { try { ctx.sidebarRight.openTab('annotations') } catch { /* no sidebar yet */ } },
          }))})), 'doc-annotation: annotated tab body')

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: 'annotations',
          title: () => T.tab,
          guide: [{ id: 'annotations', title: () => T.tab }],
        }), 'doc-annotation: annotations tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
        }, (props) => h(AnnotationsTab, Object.assign({}, props, {
          onOpen: (address, focusId) => {
            try { showDocument(address, focusId) } catch { /* address or session gone */ }
          },
          onOpenActive: () => {
            try {
              // 0) one step back in the document history
              if (goBackView()) return
              // 1) the document most recently opened in this window
              if (lastDocumentAddress !== '') {
                showDocument(lastDocumentAddress)
                return
              }
              // 2) otherwise the first annotated file, so the button always
              //    has an effect instead of silently doing nothing
              const first = allAnnotations().find(row => row.annotation.status !== 'archived')
              if (first !== undefined) {
                const address = first.annotation.address
                  || (lastSessionId !== '' ? `dsh-resource://file/session/${lastSessionId}/${encodeURI(first.path)}` : '')
                if (address !== '') {
                  showDocument(address)
                  return
                }
              }
              // 3) last resort: whatever document the sidebar currently shows
              const record = ctx.sidebarRight.active()
              const candidate = record?.contentId ?? record?.address ?? record?.uri
              if (typeof candidate === 'string' && candidate.startsWith('dsh-resource://')) showDocument(candidate)
            } catch { /* no active tab */ }
          },
        })))), 'doc-annotation: annotations tab body')

        ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'doc-annotation-dock',
          order: 20,
        }, (props) => h(DockSafe, Object.assign({}, props, {
          onAutoOpen: (address) => {
            openView(address)
            try { ctx.sidebarRight.openTab('annotated') } catch { /* sidebar not mounted */ }
          },
          // The always-available entry: no document toolbar seat is dispatched
          // for extensions in this build, so the composer dock carries it.
          onOpenAnnotated: () => {
            if (lastDocumentAddress !== '') openView(lastDocumentAddress)
            try { ctx.sidebarRight.openTab('annotated') } catch { /* sidebar not mounted */ }
          },
        })))), 'doc-annotation: composer dock')

        void refresh().then(() => {
          // Reopen the last annotated document so a reload lands back in the
          // view that can show its highlights.
          const first = allAnnotations().find(row => row.annotation.address)
          if (!first) return
          openView(first.annotation.address)
          try { ctx.sidebarRight.openTab('annotated') } catch { /* sidebar not mounted */ }
        })
      },
    }
  },
})



















































































