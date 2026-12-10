#!/usr/bin/env node
/**
 * One-time backfill: archived annotations created before `archivedAt` existed
 * get an estimated close time, flagged as inferred so the UI can stay honest.
 *
 * Usage: node tools/backfill-archived-at.mjs [path-to-annotations.json]
 * Defaults to %DSH_PROFILE_DIR%\storage\doc-annotation\annotations.json and
 * falls back to ~/.dsh/profiles/desktop/storage/doc-annotation/annotations.json.
 */

import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const candidates = [
  process.argv[2],
  process.env.DSH_PROFILE_DIR ? join(process.env.DSH_PROFILE_DIR, 'storage', 'doc-annotation', 'annotations.json') : undefined,
  join(homedir(), '.dsh', 'profiles', 'desktop', 'storage', 'doc-annotation', 'annotations.json'),
].filter(Boolean)

const target = candidates.find(path => existsSync(path))
if (!target) {
  console.error('backfill: no annotations.json found in:\n  ' + candidates.join('\n  '))
  process.exit(1)
}

const raw = await readFile(target, 'utf8')
const store = JSON.parse(raw)
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const backup = `${target}.bak-${stamp}`
await copyFile(target, backup)

let changed = 0
for (const entry of Object.values(store.files ?? {})) {
  for (const annotation of entry.annotations ?? []) {
    if (annotation.status !== 'archived' || typeof annotation.archivedAt === 'string') continue
    const estimate = annotation.resolvedAt ?? annotation.sentAt ?? annotation.createdAt ?? null
    if (estimate === null) continue
    annotation.archivedAt = estimate
    annotation.archivedAtInferred = true
    changed += 1
  }
}

if (changed === 0) {
  console.log(`backfill: nothing to do in ${target}`)
  process.exit(0)
}

await writeFile(target, JSON.stringify(store, null, 2) + '\n', 'utf8')
console.log(`backfill: ${changed} annotation(s) stamped (inferred) in ${target}`)
console.log(`backfill: backup ${backup}`)
