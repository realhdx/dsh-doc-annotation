# Installation

Two ways to install. Both end with a **restart of DSH** — client-side plugin code is only evaluated when the app starts.

## 1. In-app plugin manager (simplest)

1. Put this folder somewhere stable, for example `%USERPROFILE%\.dsh\plugins\dsh-doc-annotation`.
2. In DSH: *Plugins → install bundle* and pick that folder (or point it at the folder path).
3. Restart DSH.
4. Open a Markdown file's preview and click the comment icon in the document toolbar to switch to the annotated view.

## 2. Manual profile wiring

Given `<profile>` = `%USERPROFILE%\.dsh\profiles\<name>` and `<plugin>` = the folder holding `package.json`:

1. Back up `<profile>\package.json`.
2. Add the dependency and register the bundle:

```json
{
  "dependencies": { "dsh-doc-annotation": "link:C:/path/to/dsh-doc-annotation" },
  "dsh": { "profile": { "bundles": [ "...existing bundles...", "dsh-doc-annotation" ] } }
}
```

3. Make the package resolvable from the profile:

```cmd
mkdir "<profile>\node_modules"
mklink /J "<profile>\node_modules\dsh-doc-annotation" "C:\path\to\dsh-doc-annotation"
```

(If your DSH runs `pnpm install` for the profile, it will recreate this link from the `link:` dependency — that is fine and equivalent.)

4. Restart DSH.

## Verifying the install

```powershell
# host side is alive (port from the app URL, usually shown as http://127.0.0.1:<port>)
Invoke-WebRequest 'http://127.0.0.1:<port>/doc-annotation/all' -UseBasicParsing
# expect 200 with {"version":1,"files":{...},"settings":{...},"meta":{...}}

# parser regression check
node <plugin>\tools\parse-smoke.mjs
# expect: parse-smoke: PASS
```

In the UI:

- a comment icon appears in the document preview toolbar;
- clicking it opens the **annotated view** tab;
- selecting text shows the quote/comment popover below the selection;
- the agent sees the `annotations` tool.

## Uninstalling

1. Remove `"dsh-doc-annotation"` from `dependencies` and from `dsh.profile.bundles`.
2. Delete `<profile>\node_modules\dsh-doc-annotation` (the junction, not its target).
3. Optionally delete `<profile>\storage\doc-annotation` (this destroys your annotations).
4. Restart DSH.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| No comment icon in the toolbar | client bundle not loaded | restart DSH; check the bundle id is in `dsh.profile.bundles` |
| `GET /doc-annotation/all` 404 | host module not loaded | reinstall the bundle, restart |
| Annotations appear in the list but not in the text | the file was edited, or you are in the built-in preview | open the annotated view; edits shift anchors |
| UI changes do not appear | client code loads only at start-up | restart DSH |
| `parse-smoke: FAIL (non-existent theme tokens)` | the client uses theme variables that do not exist | keep only `--dsw-alias-*` names that the host defines |
