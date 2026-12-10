# dsh-doc-annotation — inline document annotations for DeepSeek Harness

[简体中文](README.md) · **English**　｜　[Overview](#overview) · [Install](#installation) · [Configuration](#configuration) · [Limitations](#known-limitations)

Reviewing on paper happened in the margin: one pen, one "think about this again", and the note lived exactly where the problem was.

Then drafts moved into computers, and comments moved into Word and PDF. The note and the text drifted apart — a sidebar bubble, a separate copy, a copy back, and somewhere in that round trip the versions quietly diverged.

Then the writing side stopped being only human. An agent can produce ten drafts a night, so the bottleneck moved from *writing* to *saying precisely what should change*: describe "that sentence in the third paragraph", or paste the whole section and explain the context again. **The form keeps changing; the need does not — a note has to sit next to the text, and it has to be received intact.**

An agent can rewrite a paragraph ten times over. Why does "change this sentence" still rely on copy-paste and "the third paragraph"?

dsh-doc-annotation puts the margin back: open the Markdown draft in the DSH right sidebar, select the sentence you mean, and comment on it. The note travels with your next message as context for the agent; it answers, you confirm, resolved items archive themselves, and anything can be recalled. **The note stays beside the text instead of dissolving into the chat log.**

It is a DSH plugin bundle (a host module and a client module), version `0.1.0`.

## Overview

| Scenario | Behaviour |
| --- | --- |
| Marking issues while reading | The sidebar's annotated view renders Markdown itself (headings, lists, quotes, inline code, fenced blocks); annotated ranges are highlighted and tagged with their line number |
| Commenting on a passage | A small popover with **Quote** / **Comment** appears below the selection without covering it, and closes when the selection is cleared |
| Writing while keeping the text in view | The editor docks at the bottom of the pane (at most about one third of its height, scrollable inside), so the document stays visible; Enter saves, Shift+Enter adds a line |
| Continuing the discussion | Each annotation is a thread: both sides can reply, edit the note, resolve (that is, archive), reopen (recall) or delete |
| Reviewing what happened | A timeline records creation, first delivery, every reply, resolution and archiving; the list shows a summary line, the panel shows the full history |
| Working across files | The list aggregates every document; **Jump** locates the anchor and flashes it, **Back** walks the visit history, and entries can be grouped by file |
| Keeping the record after archiving | Each delivery is written to `meta.deliveries` (last 100, including the exact text sent) and can be replayed with `annotations(action: "history")` |
| Keeping the page tidy | After replying that an issue is fixed, the agent archives the annotation in the same turn; it can be recalled from **Show archived → Continue discussion** |

## Installation

Choose either path. **Both end with a restart of DSH**: the client module is loaded only at start-up.

| Install it yourself | Hand it to an AI |
| --- | --- |
| Download the ZIP and its `.sha256` from the [v0.1.0 release](https://github.com/realhdx/dsh-doc-annotation/releases/tag/v0.1.0) and follow [INSTALL.md](INSTALL.md). | Send the sentence below to an agent that can operate the target machine; it follows [the AI deploy guide](docs/AI-DEPLOY.md), installs, verifies and reports back. |

```text
Download the latest dsh-doc-annotation release from https://github.com/realhdx/dsh-doc-annotation/releases
and follow docs/AI-DEPLOY.md inside the package to install it into the target DSH profile, restart DSH,
and verify both the HTTP route and the UI. Report what you checked.
```

### Requirements

- A working DSH installation (this release was developed and verified on `0.2.2-rc.5`).
- The target profile's `package.json` must be **UTF-8 without a BOM**; with a BOM, DSH fails at start-up with `Unexpected token ''`.
- Annotations cover Markdown and plain text; PDF and Word keep the built-in preview.

## Configuration

Set these in the plugin row's `config` (or the profile's `cordis.patch.yml`):

| Key | Default | Meaning |
| --- | --- | --- |
| `attachMode` | `context` | Annotations join the turn as context with no extra chat message and a receipt above the composer; `message` sends them as a separate message instead |
| `clearOnSend` | `false` | When `true`, annotations are deleted after delivery; by default they are kept and marked as sent |
| `theme` | `auto` | Follows the host appearance; `light` / `dark` force the panel colours |
| `maxAnnotationsPerFile` | `500` | Per-file limit |
| `storageDir` | profile `storage/doc-annotation` | Overrides the storage directory |

Full reference: [docs/CONFIG.md](docs/CONFIG.md).

## Where annotations live

`<profile>/storage/doc-annotation/annotations.json`. Nothing is written into the workspace or committed to version control, and the data stays on that machine — it does not travel with the repository or the plugin folder.

## Known limitations

- Inline annotations cover Markdown and plain text only.
- Highlights appear in the plugin's annotated view, not in the built-in preview.
- The document pane cannot reach the composer's editor API, so **Quote copies the passage to the clipboard** instead of inserting it into the draft.
- In `context` mode the attached annotations are not part of the chat transcript; the composer receipt, the delivery log and the annotation timeline are the record.
- Client code does not hot-reload: interface changes take effect after restarting DSH.
- Records archived before 0.1.0 carry an estimated `archivedAt` marked `archivedAtInferred`.

## Layout

```
index.js              host: storage, HTTP routes, agent tool, delivery hooks
client.js             React UI: annotated view, popover, docked panel, list, composer dock
cordis.patch.yml      plugin row and defaults
locale/               plugin page strings
docs/DETAIL.md        behaviour and limits in detail
docs/CONFIG.md        every configuration key
docs/AI-DEPLOY.md     unattended install guide for an agent
tools/parse-smoke.mjs regression check for the Markdown parser and theme tokens
tools/backfill-archived-at.mjs one-off migration for old archived records
```

## License

MIT — see [LICENSE](LICENSE).
