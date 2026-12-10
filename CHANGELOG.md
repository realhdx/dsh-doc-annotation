# Changelog

All notable changes to this project. The format follows Keep a Changelog; versions follow SemVer.


## [0.1.1] — 2026-12-10

### Fixed

- **Entry point.** No document-toolbar seat is dispatched for extensions in this DSH build, so a fresh install had no way into the annotated view. The composer dock now always carries a 「批注视图」 button that opens it; the button sits beside the delivery receipt when one exists.
- **Client factory id.** The module registered itself as `@local/dsh-doc-annotation-v2` while the package is `dsh-doc-annotation`; the mismatch made DSH register the same client twice and crash the renderer (`duplicate factory registration`).
- The annotated tab type no longer declares a guide entry; a resource type claiming file patterns should not also claim a guide box.

## [0.1.0] — 2026-12-10

First public release.

### Added

- Annotated Markdown view in the DSH right sidebar: headings, lists, quotes, inline code and fenced blocks, with annotated ranges highlighted and badged by line number.
- Selection popover with **Quote** (copies the passage) and **Comment**, placed below the selection and dismissed when the selection collapses.
- Docked comment panel at the bottom of the pane (max 34% height, scrolls internally) so the document stays visible while writing.
- Comment threads: replies from you and from the agent, inline editing, resolve (which archives), reopen (which recalls), archive, delete, close.
- Timeline per annotation: `createdAt`, `sentAt`, `replies[].at`, `resolvedAt`, `archivedAt`; a one-line summary in the list and a collapsible history in the panel.
- Cross-document list with jump-to-anchor (scrolls and flashes, including archived annotations rendered temporarily), multi-level back history, and optional grouping by file.
- Delivery with the next message: `attachMode: context` injects pending annotations into the turn's first step (no extra chat bubble) and leaves a receipt line in the composer area; `attachMode: message` sends them as a separate user message.
- Delivery log: `meta.deliveries` keeps the last 100 payloads (timestamp, mode, annotation ids and the exact text), readable through `annotations(action: "history")`.
- Agent tool `annotations` with `list`, `reply`, `resolve`, `reopen`, `archive`, `history`.
- `clearOnSend`, `theme` (`auto`/`light`/`dark`), `attachMode`, `maxAnnotationsPerFile`, `storageDir` configuration.
- `tools/parse-smoke.mjs`: regression check for the Markdown parser (blank-line infinite loop) and a guard against non-existent theme tokens.
- `tools/backfill-archived-at.mjs`: one-off migration that stamps `archivedAt` on records archived before this release, marking them `archivedAtInferred`.

### Known limitations

- Markdown and plain text only; PDF and Word have no inline annotations.
- Client code is loaded at start-up only: UI changes require restarting DSH.
- The composer editor API is not reachable from a document pane, so Quote copies to the clipboard instead of inserting a quote block.
- In `context` mode the attached comments are not part of the chat transcript; the receipt, the delivery log and the annotation timeline are the record.
- Annotations are stored per machine, inside the profile; they are not synchronised between devices.

