# dsh-doc-annotation

Inline document annotations for [DeepSeek Harness](https://github.com/deepseek-ai) (DSH): read a Markdown draft in the right sidebar, select a sentence, leave a comment, and the agent receives it as context for its next turn — the way margin notes work on paper.

> Version 0.1.0 — first public release. Behaviour and configuration are documented below; the plugin is a DSH bundle, not an MCP server or a skill.

## What it does

- **Annotated Markdown view** in the right sidebar: headings, lists, quotes, inline code and fenced blocks render normally, and annotated ranges are highlighted with a line-number badge.
- **Selection popover** with two actions, placed *below* the selection so it never covers the text you picked:
  - **Quote** — copies the passage to the clipboard;
  - **Comment** — opens a docked editor at the bottom of the pane, leaving the document visible and scrollable.
- **Comment threads** — every annotation keeps a conversation: your replies, the agent's replies, `edit`, `resolve` (which archives it), `reopen` (which recalls it), `delete`.
- **Timeline** — creation, first delivery, every reply, resolution and archiving are stored; the list shows a one-line summary and the panel shows the full history.
- **Cross-document list** — annotations from every file in one list, with `jump` (scrolls to the anchor and flashes it), `back` (multi-level document history) and optional grouping by file.
- **Delivery with the next message** — pending annotations are attached to the turn when you send your message; they do not arrive as a separate chat bubble. A receipt line in the composer area confirms what went out.
- **Agent tool** — the `annotations` tool lets the agent list, reply to, resolve, archive and reopen annotations; the documented habit is to reply and then resolve in the same turn, so the page stays clean while the record survives.

## Install

Requires a DSH installation with a profile (this release was developed against DSH `0.2.2-rc.5`).

### From a folder (recommended while iterating)

```powershell
# 1) copy this repository folder somewhere stable, e.g. %USERPROFILE%\.dsh\plugins\dsh-doc-annotation
# 2) add it to a profile
dsh plugin install <path-to-folder>      # if your build has the plugin CLI
# or use the in-app plugin manager: install bundle → pick the folder
# 3) restart DSH (client-side plugin code is only loaded at start-up)
```

Manual installation is documented in [INSTALL.md](INSTALL.md): edit `<profile>/package.json`, add the `link:` dependency and the bundle id, then create the junction in `node_modules`.

### Updating

Replace the folder contents and restart DSH. Host-side changes (routes, tools) reload when the bundle is reinstalled; **client-side changes only take effect after a restart**.

## Configuration

Set these in the plugin row's `config` (or in the profile's `cordis.patch.yml`):

| Key | Default | Meaning |
|---|---|---|
| `clearOnSend` | `false` | `true` deletes annotations after delivery; `false` keeps them and marks them delivered |
| `attachMode` | `context` | `context` joins the turn as context (no chat bubble); `message` sends a separate user message |
| `theme` | `auto` | `auto` follows the host theme; `light` / `dark` force the panel colours |
| `maxAnnotationsPerFile` | `500` | Per-file cap |
| `storageDir` | profile `storage/doc-annotation` | Override the storage directory |
| `defaultView` | `annotated` | Reserved |

Full reference: [docs/CONFIG.md](docs/CONFIG.md).

## Where annotations live

`<profile>/storage/doc-annotation/annotations.json` (fallback `~/.dsh/doc-annotation/`). Nothing is written into your workspace, and nothing is committed to git. Annotations are per-machine: they do not travel with the repository or the plugin folder.

## Known limitations

- Markdown and plain text only; PDF and Word keep the built-in preview and have no inline annotations.
- Highlights only exist in the plugin's own annotated view, not in the built-in preview.
- The composer's editor API is not reachable from a document pane, so **Quote copies to the clipboard** instead of inserting a quote block.
- In `context` mode the attached comments do not appear in the chat transcript; the composer receipt and the annotation timeline are the record.
- Client code cannot hot-reload: every UI change requires restarting DSH.
- Annotations archived before 0.1.0 have an estimated `archivedAt` marked `archivedAtInferred`.

## Layout

```
index.js              host side: storage, HTTP routes, agent tool, delivery hooks
client.js             React UI: annotated view, selection popover, panel, list, composer dock
cordis.patch.yml      plugin row and defaults
locale/               plugin page strings
docs/DETAIL.md        behaviour and limits in detail
docs/CONFIG.md        every configuration key
tools/parse-smoke.mjs regression check for the Markdown parser and theme tokens
tools/backfill-archived-at.mjs  one-off migration for old archived records
```

## Development

```powershell
# parser + theme-token regression check (needs Node 20+)
node tools/parse-smoke.mjs

# host routes of a running DSH (port from the app URL)
Invoke-WebRequest 'http://127.0.0.1:<port>/doc-annotation/all' -UseBasicParsing
```

The plugin has no build step: `client.js` is a plain ES module registered through `window.__ModuleLoader__`.

## 中文简介

在 DSH 右侧栏打开一份 Markdown 稿件，选中文字即可「引用」或「批注」；批注存本机 profile，随你下一条消息作为上下文交给 agent，agent 用 `annotations` 工具读取、回复与归档。批注支持线程、编辑、解决（=归档）、继续讨论（召回）、时间线与跨文档列表。详见 [docs/DETAIL.md](docs/DETAIL.md)。

## License

MIT — see [LICENSE](LICENSE).
