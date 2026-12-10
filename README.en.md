# dsh-doc-annotation — inline document annotations for DeepSeek Harness

[简体中文](README.md) · **English**　｜　[Features](#what-it-does) · [Install](#get-started) · [Configuration](#configuration) · [Limits](#known-limitations)

Read a Markdown draft in the DSH right sidebar, select a sentence, and leave a comment the way you would write in a paper margin. Pending annotations travel with your next message as context for the turn; the agent reads, answers and archives them through a tool.

> Version `0.1.0`, first public release. This is a **DSH plugin bundle** (a host module and a client module), not an MCP server and not a skill.

## What it does

| You want to | What happens |
| --- | --- |
| Comment while reading | The sidebar's annotated view renders headings, lists, quotes, inline code and fenced blocks; annotated ranges are highlighted with a line-number badge |
| Talk about a passage | A small popover with **Quote** / **Comment** appears *below* your selection, never covering it, and disappears when you clear the selection |
| See the text while writing | The editor docks at the bottom of the pane (max ~1/3 height, scrolls inside), so the document stays visible; Enter saves, Shift+Enter adds a line |
| Discuss, not just drop a note | Every annotation is a thread: both sides reply, edit, resolve (= archive), reopen (recall), delete |
| Reconstruct later | A timeline records creation, first delivery, every reply, resolution and archiving — one line in the list, full history in the panel |
| Manage several files | The list spans documents; **jump** scrolls to the anchor and flashes it, **back** walks the document history, optional grouping by file |
| Keep the record after archiving | Each delivery is logged in `meta.deliveries` (last 100, including the **exact text sent**), replayable with `annotations(action: "history")` |
| Keep the page clean | After replying that an issue is fixed the agent archives the annotation in the same turn; you can recall it from **Show archived → Continue discussion** |

## Get started

Pick one path. **Either way, restart DSH afterwards** — client-side plugin code is only loaded at start-up.

| Install it yourself | Hand it to an AI |
| --- | --- |
| Download the ZIP and its `.sha256` from the [v0.1.0 release](https://github.com/realhdx/dsh-doc-annotation/releases/tag/v0.1.0) and follow [INSTALL.md](INSTALL.md). | Send the line below to an agent that can operate the target machine; it follows [the AI deploy guide](docs/AI-DEPLOY.md), installs, verifies and reports back. |

```text
Download the latest dsh-doc-annotation release from https://github.com/realhdx/dsh-doc-annotation/releases
and follow docs/AI-DEPLOY.md inside the package to install it into the target DSH profile, restart DSH,
and verify both the HTTP route and the UI. Report what you checked.
```

### Requirements

- A working DSH installation (this release was developed and verified on `0.2.2-rc.5`).
- The target profile's `package.json` must be **UTF-8 without a BOM** — a BOM makes DSH fail at start-up with `Unexpected token ''`.
- Markdown and plain text only; PDF and Word keep the built-in preview.

## Configuration

Set these in the plugin row's `config` (or the profile's `cordis.patch.yml`):

| Key | Default | Meaning |
| --- | --- | --- |
| `attachMode` | `context` | Annotations join the turn as context (no chat bubble, receipt in the composer); `message` sends a separate user message instead |
| `clearOnSend` | `false` | `true` deletes after delivery; `false` keeps the record and marks it delivered |
| `theme` | `auto` | Follows the host; `light` / `dark` force the panel colours |
| `maxAnnotationsPerFile` | `500` | Per-file cap |
| `storageDir` | profile `storage/doc-annotation` | Override the storage directory |

Full reference: [docs/CONFIG.md](docs/CONFIG.md).

## Where annotations live

`<profile>/storage/doc-annotation/annotations.json`. Nothing is written into your workspace or committed to git, and annotations stay on that machine — they do not travel with the repository.

## Known limitations

- Inline annotations for Markdown and plain text only.
- Highlights exist only in the plugin's annotated view, not in the built-in preview.
- The composer's editor API is unreachable from a document pane, so **Quote copies to the clipboard** rather than inserting a quote block.
- In `context` mode the attached comments are not part of the chat transcript; the composer receipt, the delivery log and the annotation timeline are the record.
- Client code cannot hot-reload: every UI change requires restarting DSH.
- Records archived before 0.1.0 carry an estimated `archivedAt` marked `archivedAtInferred`.

## Layout

```
index.js              host: storage, HTTP routes, agent tool, delivery hooks
client.js             React UI: annotated view, popover, panel, list, composer dock
cordis.patch.yml      plugin row and defaults
locale/               plugin page strings
docs/DETAIL.md        behaviour and limits in detail
docs/CONFIG.md        every configuration key
docs/AI-DEPLOY.md     unattended install guide for an agent
tools/parse-smoke.mjs parser and theme-token regression check
tools/backfill-archived-at.mjs one-off migration for old archived records
```

## License

MIT — see [LICENSE](LICENSE).
