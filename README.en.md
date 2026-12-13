# dsh-doc-annotation: inline document annotations for DeepSeek Harness

[简体中文](README.md) · **English**　｜　[Overview](#overview) · [Install](#installation) · [Configuration](#configuration) · [Limitations](#known-limitations)

An agent can turn out ten drafts a night. Thanks to it, scaffolding a draft is easy; the fine pass is not: which sentence is wrong, and how should it read, said plainly enough for the other side to find it and fix it. The agent writes the draft and the agent revises it, and yet the day still goes into translating the request: gesturing at the screen, trying to explain what is still wrong with "that sentence in the third paragraph". As the tool gets stronger, this **cost of explaining** only becomes more visible: pointing at one sentence takes a paragraph describing it.

Oh no. A whole childhood of corrections never turned me into a linguist or a logician, and I barely learned to say things to people clearly; so why is it that the moment the other side becomes an agent, I am asked to take yet another course in incantations called "prompt engineering"? The incantation is necessary.

That ticket was issued long ago. **People with paper wrote the note beside the very sentence that needed it**: the position itself carried the context, and who said what where was obvious without a separate conversation.

dsh-doc-annotation brings that margin back to the screen: open the Markdown draft in the DeepSeek Harness (DSH) right sidebar and comment on the sentence you mean. The note travels with your next message as context for the agent, it answers, you confirm, resolved items archive themselves and can be recalled. **The note stays beside the text instead of dissolving into the chat log.**

It is a DSH plugin bundle (a host module and a client module), version `0.2.18`. **The pen goes back in your hand**, and the tool becomes the efficient help it was meant to be.

## Supported formats

The annotated view picks a renderer per file: text formats take text annotations, paginated and image formats take dragged regions.

| Format | View | Text annotation | Region annotation | Notes |
| --- | --- | --- | --- | --- |
| `.md` `.markdown` | Annotated view (highlight + line number) | ✅ | — | Math in `$…$` / `$$…$$` / `\(…\)` / `\[…\]` renders as MathML (fractions, roots, sub/superscripts, Greek, sums and integrals, `aligned` and other environments) |
| `.txt` `.log`, other plain text | Text view | ✅ | — | Same selection and highlight as Markdown |
| `.csv` `.tsv` | Table view | ✅ | — | Sticky header; cells keep source offsets, so selecting cell text annotates it |
| `.pdf` | Page view | ✅ | ✅ | Rendered with pdf.js, page by page; text layer selectable, regions draggable |
| `.docx` `.doc` `.odt` `.rtf` | Page view | ✅ | ✅ | Converted to PDF by Office or a local converter first, so the layout matches Word; cached under `storage/doc-annotation/pdf/` |
| `.pptx` `.xlsx` | Page view | ✅ | ✅ | Same conversion, paginated per slide or sheet |
| `.png` `.jpg` `.jpeg` `.gif` `.webp` `.bmp` | Image view | — | ✅ | Drag a region; a click on empty space dismisses the strip |

Formulas inside paginated files (PDF/Word/PPT/Excel) are drawn by the converter as page content: they cannot be selected character by character, but you can annotate them by **dragging a region** over them.

## Overview

| Scenario | Current behaviour |
| --- | --- |
| Saying it on the page | Select a passage to quote or comment: the commented text is highlighted with its number, and paginated files also take dragged regions |
| Keeping the text in sight | The editor docks at the bottom of the pane, so the document stays visible; the pending selection stays highlighted while you type; Enter saves, Shift+Enter adds a line |
| Annotations join the message | A saved annotation enters the input as a blue quote and rides your next message; the switch above turns the batch off, and `>` expands a per-item checklist |
| One thread per remark | Both you and the agent can reply, edit, resolve (which archives), recall or delete |
| Handled items leave the page | Once the agent confirms a fix it archives in the same turn; recall from "Show archived → Continue discussion" |
| Reconciling later | The timeline records creation, delivery, every reply and archiving; the delivered text stays in `meta.deliveries`, replayable with `annotations(action:"history")` |
| Managing several files | One cross-document list with jump-to-anchor and grouping by file |

## Installation

Pick one path; installation finishes with a DSH restart.

| Install it yourself | Hand it to an AI |
| --- | --- |
| Download the ZIP and its `.sha256` from the [v0.2.18 release](https://github.com/realhdx/dsh-doc-annotation/releases/tag/v0.2.0) and follow [INSTALL.md](INSTALL.md). | Send the line below to an agent that can operate the target machine; it follows [the AI deploy guide](docs/AI-DEPLOY.md) and verifies the result. |

```text
Download the latest dsh-doc-annotation release from https://github.com/realhdx/dsh-doc-annotation/releases
and follow docs/AI-DEPLOY.md inside the package to install it into the target DSH profile, restart DSH,
and verify both the HTTP route and the UI. Report what you checked.
```

Requirements: a working DSH (this release was verified on `0.2.2-rc.5`), and a profile `package.json` that is **UTF-8 without a BOM**; a BOM makes DSH fail at start-up with `Unexpected token ''`.

## Configuration

Set these in the plugin row's `config`:

| Key | Default | Meaning |
| --- | --- | --- |
| `attachMode` | `context` | Annotations join the turn as context with no chat bubble; `message` sends them separately |
| `clearOnSend` | `false` | `true` deletes after delivery, `false` keeps and marks them sent |
| `theme` | `auto` | Follow the host appearance, or force `light` / `dark` |
| `maxAnnotationsPerFile` | `500` | Per-file limit |
| `storageDir` | profile `storage/doc-annotation` | Overrides the storage directory |

Details: [docs/CONFIG.md](docs/CONFIG.md).

## Where annotations live

`<profile>/storage/doc-annotation/annotations.json`: annotations live on their own here, so the workspace stays untouched and version control needs no change.

## Boundaries

- Inline text annotations cover Markdown, plain text, CSV/TSV and the text layer of paginated files (PDF/Word/PPT/Excel); region annotations cover paginated files and images.
- Word, PowerPoint and Excel are converted to PDF first, so you see the **converted layout**; the conversion needs Office or LibreOffice on that machine.
- Formulas inside paginated files are part of the page content and cannot be selected individually; use Markdown to annotate a formula on its own.
- A saved annotation enters the input as a quote; the composer API only appends, so **the plugin cannot retract an inserted block** — press Backspace to remove it, while the switch merely stops future insertions.
- Interface changes take effect after a DSH restart, since client modules load at start-up.
- Records archived before 0.1.0 carry an estimated `archivedAt`, marked `archivedAtInferred`.


### Formula glyphs and quote text (0.2.17+)

- Select `K`, `=`, a subscript `2`, or the second `K_k` inside a rendered formula: only the selected glyph is highlighted. The note stores the selected glyphs (`prefix`) and which occurrence was picked (`suffix`).
- The quote button inserts the selected glyphs or visible text (for example `K k`, `下文考察 Φ 的两种形式`), never the whole LaTeX or Markdown source.

## Layout

```
index.js              host: storage, HTTP routes, agent tool, delivery hooks
client.js             React UI: annotated view, popover, docked panel, list, composer dock
cordis.patch.yml      plugin row and defaults
locale/               plugin page strings
docs/DETAIL.md        behaviour and limits
docs/CONFIG.md        every configuration key
docs/AI-DEPLOY.md     unattended install guide for an agent
tools/parse-smoke.mjs parser and theme-token regression check
tools/backfill-archived-at.mjs one-off migration for old records
tools/restart-and-wake.ps1 restarts DSH and wakes a session (see docs/RESTART-TOOL.md)
```

## License

MIT, see [LICENSE](LICENSE).




















































