# Configuration reference

Every key lives in the plugin row's `config`, i.e. in the profile's `cordis.patch.yml`:

```yaml
- insert:
    - id: doc-annotation
      name: dsh-doc-annotation
      config:
        clearOnSend: false
        attachMode: context
        theme: auto
        maxAnnotationsPerFile: 500
        # storageDir: D:/dsh-annotations
```

Restart DSH after changing client-visible keys (`theme`). `clearOnSend`, `attachMode`, `maxAnnotationsPerFile` and `storageDir` are read on the host and take effect immediately after the bundle reloads.

## `clearOnSend`

- `false` (default) — after delivery the annotation is marked `sent` and stays in the list, so you can check whether the revision actually addressed it.
- `true` — the record is deleted as soon as it has been delivered. This mirrors the "comments disappear once sent" behaviour of some editors. The thread and its history are lost.

## `attachMode`

Controls how pending annotations reach the agent when you send a message.

- `context` (default) — on the first step of the turn they are added to the step's input as model-facing context. No extra chat bubble appears; the composer area shows a receipt (`上一条消息已附带 N 条批注`). Traceable through the annotation list and its timeline.
- `message` — the host submits a separate user message containing the `## User Comment` blocks. Visible in the transcript, but it is a second message.

The composer dock's **send now** button always uses the `message` path, regardless of this setting.

## `theme`

- `auto` (default) — the panel uses the host theme tokens and `color-scheme: light dark`, so it follows the app/system appearance.
- `light` / `dark` — force the panel colours. Useful when the host theme and your preferred reading contrast differ.

All panel colours are taken from `--dsw-alias-*` tokens with system-colour fallbacks (`Canvas`, `CanvasText`, `ButtonFace`); a missing token can therefore never produce dark-on-dark text.

## `maxAnnotationsPerFile`

Upper bound per file (default `500`). Reaching it returns `no annotation slots left` instead of growing without limit.

## `storageDir`

Overrides the storage location. Default:

1. `%DSH_PROFILE_DIR%\storage\doc-annotation`
2. `~/.dsh/doc-annotation` when the host process has no profile directory

The file is `annotations.json`, written atomically (temp file + rename). Annotations are keyed by workspace-relative path, with absolute paths normalised the same way when they live under a registered workspace root.

## `defaultView`

Reserved. The client currently always registers the annotated view as an `extension`-tier document view.

## Data shape

```jsonc
{
  "version": 1,
  "files": {
    "docs/draft.md": {
      "path": "docs/draft.md",
      "updatedAt": "2026-12-10T04:51:16.837Z",
      "annotations": [{
        "id": "an_…",
        "quote": "selected text",
        "note": "what should change",
        "start": 118, "end": 139, "line": 7,
        "status": "draft",           // draft | sent | resolved | archived | stale
        "createdAt": "…", "sentAt": null, "resolvedAt": null, "archivedAt": null,
        "replies": [{ "id": "re_…", "at": "…", "by": "user", "text": "…" }]
      }]
    }
  },
  "meta": { "lastDelivery": { "at": "…", "count": 2, "mode": "context" } }
}
```
